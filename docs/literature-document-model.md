# 文献统一存储与引用模型 v0.1

日期：2026-09-09。状态：本轮讨论形成的设计基线，待实现、迁移和验收；不是当前运行能力说明。

实现进展：迁移 128 已接入首版 Extraction、Block、BlockLink 和区域 Asset，使用 Docling 后台提取，原 PDF.js 页数据保持不变。完整设计尚未全部实现，特别是文字映射、持久 Citation、切片/索引及自动补充解析；具体边界见[主解析接入 v1](document-structure-parser.md)。

目标：正文、图、表、公式、化学反应式可以分别检索、关联阅读，并准确返回原始文件。调整切片或更换模型不改变既有引用的证据依据。本设计不决定解析器、嵌入模型、最终 token 参数，也不创建数据库表。

## 1. 确定的基本约定

1. 原始文件不可被清理文字、OCR、图片描述或公式识别结果覆盖。
2. **内容块 Block 是文档结构单位；检索片段 Chunk 是可重建的索引单位。** 两者不共享身份。
3. 内容块统一具有身份、类型、父级、顺序和出处；正文、表格和图像的内容采用各自的类型化载荷。
4. 同一块的原文、清理文字、模型描述和结构化识别分别保存，明确产生方式与核验状态。
5. 引用绑定文件版本、解析版本和具体定位器，不只保存 DOI、页码或向量索引 ID。
6. 图注、表注、脚注和正文交叉引用是显式关系；这些文档关系不自动成为化学知识图谱事实。
7. 分析时可组合正文、图片及表格；只看到图注或模型描述时，不能声称已经核对原图。

## 2. 核心对象与现有系统的对应

下列名称是逻辑对象，未来物理表名可以调整。

| 对象 | 保存什么 | 与现有系统的关系 |
| --- | --- | --- |
| Document | 一份确定的源文件：`document_id`、Program、SHA-256、媒体类型、文件位置、书目信息与版本类别 | 保留现有 `literature_documents.id`，即 `LIT-…`；一个 ID 对应一个确定 PDF 文件版本 |
| Page | 物理页号、印刷页码标签、页面尺寸、CropBox、旋转信息及页面渲染参数 | 保留现有 `literature_pages` 的页级入口；新增几何信息与解析快照的对应关系 |
| Extraction | 一次确定的解析快照：`extraction_id`、Document、解析/清理/OCR 配置与版本、输入/输出哈希、状态 | 新增版本层，区分原始 PDF 不变但解析结果变化的情况 |
| PageRepresentation | 解析快照中的某页文字表示：ID、物理页号、原提取文字、文字项/位置、文字哈希、PDF 文字层或 OCR 来源 | 旧页文字可作为首个不可变表示；新 OCR/解析输出另存，不覆盖已引用表示 |
| Block | 章节、正文段落、图、表、公式等逻辑内容及其位置 | 新增；一个块可以有多个页内定位器，不受单页限制 |
| Asset | 图像裁剪、页面渲染等二进制附件及哈希、尺寸、生成配置、来源区域 | 文件/对象存储存字节，数据库存引用；不在 JSON 或向量库内塞入大段图片字节 |
| Annotation | 清理文本、图像描述、LaTeX 转写、表格识别、分子/反应识别等派生表示及来源 | 新增；保留模型/解析器版本、输入依据、质量状态和人工修订历史 |
| BlockLink | 块之间的图注、注释、交叉引用、续接关系 | 新增文档结构关系层；与现有化学知识图谱的科学断言分开 |
| Chunk / IndexEntry | 一组块或块内片段组成的检索输入，以及关键词/向量索引版本 | 新增块级索引；现有页级检索保留为基线及兼容路径 |
| Citation | 某次回答使用的具体出处、内容快照与访问/核验记录 | 扩展当前回答引用与 Source Span，不替换已有 `LIT-…:pN` 引用 |

不同出版版本、作者接受稿和补充材料可以建立书目归组，但保留不同 Document ID。DOI 用于书目身份，不作为文件版本或内容块主键；相同标题不能单独证明两个文件是同一论文。新文件字节不同就不能复用旧文件的定位器。

Program 保有文献，Project 通过现有文献关联访问。所有新对象的访问权限由 Document 的有效 Project 关联和生命周期推导，不能仅凭知道块 ID 就读取内容。

## 3. 内容块的共同结构

| 字段 | 约定 |
| --- | --- |
| `block_id` | 不透明唯一 ID；在所属解析快照内稳定 |
| `document_id`, `extraction_id` | 必须绑定确定文件和确定解析快照 |
| `kind` | `section`、`paragraph`、`list_item`、`caption`、`footnote`、`figure`、`table`、`equation`、`scheme`、`reference_entry`、`unclassified` |
| `parent_id`, `ordinal` | 单一父级和同级阅读顺序；章节构成树，子图可以归属于整图 |
| `section_path` | 从父级关系派生的章节路径，用于展示和检索上下文，不是身份 |
| `label` | 作者原始标识，例如 `Scheme 1`、`Fig. 2(b)`、`Eq. (3)`；保留原写法 |
| `content` | 与类型相符的原始提取内容；没有可靠文字时允许为空，但保留图像区域 |
| `locators[]` | 对应原页文字范围或页面区域；支持跨页、跨栏和不连续区域 |
| `content_hash` | 对该块内容、定位和所属快照的规范序列化计算哈希 |
| `quality` | 提取方式、是否存在缺失/阅读顺序不确定；可追溯到解析快照 |

章节块的定位器指向标题，不假装它覆盖章节内所有内容。页眉、页脚、重复印刷信息作为页面附属项保存，默认不进入正文索引。参考文献条目单独分类，不能因为正文引用了某篇文章，就声称系统已经获取并阅读了该文献。

同一块可以横跨两页：保留一个逻辑 Block 和两个定位器。图在某页而讨论文字在下一页时，分别保存两个块，通过 BlockLink 关联。不要靠物理距离直接认定“最近的段落就是这张图的解释”。

## 4. 各类内容的载荷

| 类型 | 必须保留 | 可选派生内容与边界 |
| --- | --- | --- |
| 正文 / 列表 | 原提取文字、原页映射、段落/列表顺序 | 清理文字作为 Annotation，并保存从清理范围到原提取范围的映射；化学连字符、负号、希腊字母、上下标不能盲目删除 |
| 图 / 子图 | 整图区域、清晰图像 Asset、作者图号、子图标识及布局 | 视觉描述、坐标轴/图例识别、曲线数据为派生 Annotation；估读数值与作者原报数值分开 |
| 表 | 整表身份、所有来源区域/图像、表题、表头、单元格行列与合并关系、单位、脚注 | 结构化表格识别保留提取/核验状态；不得把空白、`n.d.`、`<1` 自动变成 0 |
| 数学公式 | 公式区域/图像、编号、可提取的原始符号 | LaTeX 转写作为 Annotation；符号定义、单位和适用条件通过相关正文链接保存，不补猜缺失定义 |
| 化学 Scheme | 整个反应图、箭头、结构图、文字条件和作者图号的空间位置 | 分子结构、反应物/产物角色、箭头类型、SMILES 等为派生 Annotation；保留原图，识别成功不等于化学事实已确认 |
| 图注 / 表注 / 脚注 | 独立的文字块与原文定位 | 与目标块显式关联，避免其身份依赖将来的切片方式 |

表格单元格最小结构为 `cell_id, row, column, row_span, column_span, role, raw_text, locators[]`。`role` 可为表头、行标题或数据等。单元格集合属于确定的表格结构 Annotation，`cell_id` 在该 Annotation 内稳定；引用单元格时同时保存 Annotation ID。Table 块保有原图/位置和可用结构表示的引用；识别失败时结构可以为空，不能丢掉整表。规范化数值、单位转换结果另存 Annotation，并指向原结构版本及 cell ID。

跨页表格保留一个逻辑表，重复表头记录其物理来源；不能因此生成两张独立实验表。检索时可以按行组分块，但每组携带所需表头、单位、脚注引用和整表 ID。

Annotation 的最小字段为 `annotation_id, subject_ref, kind, payload, input_refs, producer, producer_version, input_hash, origin, review_status, confidence, created_at, supersedes_id`。`subject_ref` 可以指向块或确定结构版本的单元格。`origin` 使用 `parser / ocr / model / researcher`；`review_status` 独立使用 `unreviewed / reviewed / rejected`，核验后仍保留最初产生方式。置信度未知时为 null，不把不同模型的分数直接视作同一尺度。`reviewed` 表示核对过提取结果，不表示已经批准正式实验事实。

## 5. 定位与版本约定

### 5.1 两种定位器

- **文字定位器**：`document_id, extraction_id, page_number, text_representation_id, text_sha256, start_utf16, end_utf16, exact_text`，可另附多个图形区域。`[start, end)` 使用 JavaScript UTF-16 字符单元，便于与现有 `slice()` 行为一致；数据库的 Unicode 字符位置不能未经转换混用。`text_representation_id` 指向该解析快照中的确定原提取页文字。
- **区域定位器**：`document_id, page_number, coordinate_frame, bbox/polygon, render_profile_id`，必要时绑定裁剪 Asset。它定位原图、表或公式，不伪装成逐字文字引用。

文字选择器必须满足：对指定且哈希相符的文字表示执行 `slice(start, end)`，结果等于 `exact_text`。清理后的文字区间通过保存的映射返回一个或多个原始区间；映射不确定时降级为块/区域引用，并明确不能逐字校验。

### 5.2 页码和坐标

- `page_number` 为从 1 开始的物理 PDF 页号；`printed_page_label` 单独保存，如 `199`、`S3`、`iv`，不能混作页序号。
- 新区域统一采用 `display-top-left-normalized-v1`：经过 CropBox 和页面旋转后的显示页，以左上角为原点，横纵坐标归一化至 `[0,1]`；矩形为 `[left, top, right, bottom]`。
- Page 保存 CropBox、旋转和显示尺寸；转换实现必须显式记录版本。现有 PDF.js `text_items` 的坐标通过转换适配，不能直接当作新坐标使用。
- Asset 保存自身像素尺寸以及映射到原页的裁剪/缩放变换。多区域或跨页对象使用多个定位器，不造一个横跨不同页面的矩形。

### 5.3 解析升级与旧引用

同一 PDF 重新 OCR、更换解析器、调整清理规则或人工改正识别结果，产生新 Extraction 或新 Annotation 版本；已发布引用绑定的旧版本不可被覆盖。新版本成功完成并验证后，才切换默认检索使用的快照。

新快照的 Block 可以有新 ID，不强求解析器每次分段都一致。只有源文件、原始位置和内容验证通过时才能记录跨快照对应关系；旧引用始终按旧快照解析。现有只带页码的引用保持可打开，但不能事后伪装成具有精确块级位置的引用。

## 6. 文档引用关系

| 关系 | 方向 | 示例及限制 |
| --- | --- | --- |
| 包含 | `parent_id → 子块` | Section → Paragraph；Figure → Panel。父级关系无环，不能跨文件版本 |
| `caption_of` | Caption → Figure / Table / Scheme | 图注明确属于某对象；一段共享图注可关联多个子图 |
| `note_for` | Footnote → Table / Cell / Equation | 单元格脚注通过 `target_selector.annotation_id` 与 `cell_ids` 定位；单位或缩写解释不丢失 |
| `references` | Paragraph / Caption → 图、表、公式、Scheme 或文献条目 | 保存正文原始提及文字及其定位，如“see Scheme 1”；关联不确定时不强行落到某个对象 |
| `continues` | 当前片段 → 后续片段 | 仅用于暂时不能安全合并成一个逻辑块的续接候选，保留识别状态 |
| 派生来源 | Annotation / Chunk → 来源块、表示或 Asset | 通过各自 `input_refs` / `members` 保存，防止把模型产物误当成作者原文 |

BlockLink 最小字段为 `link_id, extraction_id, from_block_id, relation, to_block_id, mention_locator, target_selector, resolution_status, producer`。局部文档链接只解析到同一文件/快照中的目标；跨论文引用先指向本论文的 ReferenceEntry，再由独立书目解析记录关联外部 Document。

Caption 通常仍是所在章节的子块，`caption_of` 不构成第二个父级。块、定位器、Annotation 和链接的文件/快照绑定必须一致；跨版本复用只有在内容和定位重新验证后才建立明确映射。

`resolution_status` 为 `resolved / ambiguous / unresolved / rejected`。非 resolved 时允许目标为空，候选目标单独保存。正文只出现“above”“this figure”而目标不明确时，保持未解析；检索可展示候选上下文，不能宣称已经证实关联。

**文档结构关系与科学关系分开。** “某段引用 Figure 2”不是“某催化剂提高收率”。未来 Graph RAG 的科学断言应另存实体、关系、条件、测量类型、限定词、正反证据和 Citation 引用，而不是从同一切片内共现直接生成确定关系。

## 7. RAG 切片和索引契约

Chunk 最小字段为 `chunk_id, document_id, extraction_id, chunk_profile_id, members[], context_members[], retrieval_text, text_hash, token_count, tokenizer_id`。

- `members` 指向块或 Annotation 的明确表示及范围；它们是本片段的实际内容。
- `context_members` 指向补充的章节标题、图注、表头、脚注等，防止只返回孤立数值或图像。
- 标题前缀、自动摘要、图片描述进入检索输入时必须保留组成标记；不能把它们拼接后整体当成作者的连续原话。
- 单个 Chunk 不跨 Document 或 Extraction。跨论文比较在检索结果组合阶段完成。
- 正文采用结构优先、token 限长；图/公式/Scheme 保留逻辑完整性，长表按行组拆分。大小和重叠由后续评测决定，不在本合同写死。
- 论文概览和正文证据片段属于不同检索用途：概览用于选择论文、检查覆盖，具体科学结论仍需正文/图表原始依据。
- IndexEntry 绑定 `chunk_id, text_hash, representation/input hash, embedding profile/model digest, index_version`。更换 chunk 参数或嵌入模型重建索引，不修改 Citation。
- 图像首版可通过图注、相关正文和标明来源的描述参与文本检索；命中后按需读取原图。未来视觉向量是附加索引，不改变原图、块和引用的身份。

检索返回必须携带来源成员和可打开的定位器。没有原文依据的派生摘要只能作为查找线索；如果回答使用其内容，应返回并核验相应原始证据，或明确限定为尚未核验的解读。

## 8. 回答中的 Citation

Citation 持久化字段：`citation_id, document_id, extraction_id, target_block_ids, target_annotation_ids, selectors[], evidence_kind, quoted_text, interpretation, verification_status, source_hashes, access_receipt_refs`。

- `evidence_kind` 区分 `text_quote / table_cell / visual_region / formula_region / metadata`。`quoted_text` 只有存在可验证文字定位器时才填写；图像解读放在 `interpretation` 中，不能写成作者原话。
- `verification_status` 区分 `located / exact-text-matched / visually-reviewed / unresolved`，记录核验方式、执行者或模型、版本和时间；位置核验不代表化学结论正确。
- `access_receipt_refs` 指向本次工具返回的具体文字范围、表格单元格或图像 Asset 及哈希。加载整篇 PDF 或提取全部页文字不计作模型已读；只把实际交给模型或研究人员核验的内容记入阅读回执。
- `S1`、`S2` 只是某份回答中的短标签，由 AnswerCitation 映射到持久 Citation。同一页可以有多个不同引用，重新排序答案不改变证据身份。
- 点击引用：先检查当前 Project 访问权限，再打开确定的原始 PDF 和物理页，标出对应段落、图表区域或单元格。跨页引用展示所有来源页；旧页面入口继续工作。
- 若源文件不可用、权限撤销或版本不匹配，显示不可用原因；不能自动跳到相似论文或最新 OCR 后宣称原引用仍通过验证。

## 9. 用给定 Scheme 举例

示例依据是讨论中提供的截图，其图注为“Scheme 1. Levulinic acid esterification with ethanol.”。以下说明对象关联，不假设已核验该论文的 DOI 或物理 PDF 页号；正式导入后再完成页面绑定。

| 对象 | 内容或关系 |
| --- | --- |
| Scheme 块 | 保存整张乙酰丙酸与乙醇酯化反应图、作者标号 `Scheme 1` 和图像 Asset |
| Caption 块 | 保存图注原文，并以 `caption_of` 关联 Scheme |
| 正文块 | 只有实际解析到正文“Scheme 1”的提及时，才保存其 `references` 关系；截图没有给出正文，不能补造 |
| 视觉 Annotation | 可记录“图中描绘乙酰丙酸与乙醇生成乙酰丙酸乙酯和水，并有可逆箭头”的待核验解读；保留原图输入 |
| 化学 Annotation | 后续可识别各分子结构、角色和箭头；SMILES 为识别结果，不是截图中的原文 |
| 未知信息 | 这张图没有提供催化剂、温度、时间或收率，相关字段保持未知；不能从项目目标填入 |
| Citation | 图注的文字引用与整幅 Scheme 的视觉引用分别记录；正式 PDF 页面未绑定前，不伪造页码 |

把它用于苯甲酸项目时，“属于类似体系”的判断是针对项目的分析结果，不修改论文自身的源数据。

## 10. 最小实现顺序与验收

1. **先做来源与结构底座**：Document/Page/Extraction、Block、Asset、定位器和 Caption/Reference 关系；适配当前 PDF.js/已核准 OCR 输出，保留旧页码引用。
2. **再做派生表示与片段**：清理映射、表格结构、图像/公式表示、Chunk 和索引版本；优先保证原图不丢和引用可回溯，复杂化学识别可以独立迭代。
3. **接入聊天检索与阅读回执**：统一返回文本和多模态来源；之后再以这些出处构建科学图谱。

验收至少覆盖：双栏阅读顺序、跨页段落、跨页表与合并单元格、共享图注/子图、公式及符号定义、化学连字符/电荷/上下标、解析重跑后的旧引用、清理前后定位、多项目共享文献隔离、图注命中但原图未读，以及拒绝凭空填补图中未给出的反应条件。

已定：对象分层、内容块类型、派生表示隔离、版本/坐标/文字范围约定、引用关系和兼容方向。下一轮待定：解析/OCR工具评测、表格/化学图识别器、切片参数、嵌入与排序模型、物理迁移/API 方案及验收数据集。
