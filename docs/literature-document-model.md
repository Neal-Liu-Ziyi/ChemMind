# 文献统一存储与引用模型 v0.1

### 2026-09-14：原生 PDF 裁剪文字修复

Zr/Ti 催化剂论文的物理第 6 页，原文件 SHA-256 为
`8c8a6f77325694883698dba631a1feaa32d660f4dd9861f8f1a9b35c21de84e1`。
原页视觉检查显示回收方法段落一次，但已发布 Docling 段落包含 34 次重复。
当前 PDFium、PDF.js 和 docling-parse 7.18.0 的独立原生文字读取均复现
34 次回收标题/过滤短语；切换这些接口不能修复。字符框不完全重合，因此精确坐标去重也不足。

页面调用了 33 个裁剪 Form XObject，内部保留先前整页的文字流。
Form 的 BBox 只显示化学图区域，原生提取仍读出区域外的正文。
新增 `services/document-parser/native_text_audit.py` 可按页报告实际被引用的
Form 资源、裁剪框、流哈希、原生文字量和短语次数。
它跳过未调用的共享资源，记录的是资源清单而非调用次数。
文字原点在框外只作为诊断线索，不能替代完整字形可见性判断，也不授权删除文字。
合成回归保留同一个 Form 的两次真实显示，并复现被裁掉的正文被提取三次；空白页也覆盖。

`native_clip_visibility.py` 的 `native-clip-visibility-v2` 已接入 Worker。
只排除完整落在裁剪路径包围框之外、留出 1 pt 余量的填充文字对象；嵌套 Form 的矩阵逐层变换。
描边、文字裁剪模式和部分相交对象保留。修改仅发生在内存中，每个修复页都要求 2 倍渲染像素和几何完全一致；
不重新序列化 PDF，不做重复句子删除。未受影响页面仍走原后端，修复页保留原页面渲染、表格线及图像几何。
文字按字形间距分词，避免将表格整行合并成一列。新的解析配置、完整修复回执和块级来源注释一起保存，旧版本不覆盖。

26 篇/232 页本地检查定位两篇论文共 10 个受影响页面，全部通过像素比对。
Zr/Ti 回收段落恢复为一次，NBS 表格通过既有图像交叉验证恢复 15 行，44 个数值单元格全部相符。
旋转/嵌套 Form、真实重复显示、描边保留、错误删除拒绝及表格列间距均有回归检查。
按用户要求，优先完成可试用 V3，更多扫描质量和复杂裁剪评测留待试用后的质量迭代。

设计基线日期：2026-09-09；实现说明归并更新：2026-09-10。本文集中保存文献数据模型和处理流程。前半部分的完整设计仍有待实现项；后面的实现章节说明已交付范围，当前待办以 development-roadmap.md 为准。

实现进展：迁移 128–136 已接入解析快照、Block/BlockLink、区域 Asset、来源映射切片、知识卡及实体反应配对。原 PDF.js 页入口保留。完整设计中的精确文字映射、持久 Citation、向量／混合索引和自动补充解析仍未全部实现。具体行为见[解析运行](#structure-parser-runtime)、[切片](#source-mapped-chunks)、[分阶段分析](#staged-literature-analysis)和[知识卡与反应配对](#knowledge-cards-and-reaction-pairing)。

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


## Structure parser runtime

状态：已实现并做本地端到端验证，属于文献结构准备阶段；不代表已完成向量 RAG、科学图谱或通用多模态理解。

### 用户入口

“文献与来源”和“功能 → 下载与导入”中新增“文献结构解析”。新导入 PDF 在开关启用时自动排队；旧文献可逐篇点击“解析文献结构”，不会在升级时一次性重跑所有旧文件。

状态为等待、解析中、失败或“结构已提取 · 尚未核验”。完成后可以查看内容块、图表区域、表格文字、原 PDF 页链接及问题清单。结构提取和模型阅读分别统计，原页引用及原有聊天读取流程不变。

迁移 132 增加“已终止”、单篇终止和一键终止项目待处理任务。终止只取消排队/运行任务并结束解析进程组；已完成结构、切片和引用保持不变，重试会复用完成版本。未完成单篇尚无断点续解析，重试从该篇开始。运行中显示已用时和每篇 15 分钟上限；超时、系统信号和输出超限分别报告，不再把空退出码误报为依赖问题。

主页面现在统一为“项目文献与处理状态”：同一行显示文件名、DOI、物理页/文本页数、项目链接数、证据数、所选回答的引用标记、打开 PDF、解析及切片状态。可按标题/DOI/文件名搜索、按状态筛选、多选、全选当前可处理文献，并一键解析全部未处理文献。已解析/排队/处理中项目不重复派发；失败项可单独或多选重试。

批量接口每请求最多 200 个唯一目标，先校验全部文献的项目访问权限，再返回逐篇排队结果。列表的批次进度表示本次所选任务中已结束的篇数（含失败），失败数单列；它不是论文解析准确率。

迁移 130 将实时进度独立保存，避免改写完成的解析快照。后台阶段为准备 PDF、版面/正文/表格识别、保存原图区域、保存结构、生成切片。Docling 转换阶段没有可靠的逐页百分比，显示不定进度；转换完成后的原区域提取会报告实际 `n/N` 页，不称为整篇解析百分比。失效工作进程不能更新运行中的任务进度。

Sources 主页面只显示“项目文献与处理状态”。顶部整合上传 PDF、下载文件夹、待获取文献数量；后两项按需展开，文件夹组件收起后仍保持监听，切换到其他页面会停止本页面监听。单篇“检索与管理”可检索原文、打开原页、创建证据，从更多菜单访问受保护的移除和归档操作。研究计划/已归档文献与高级设置从顶部更多工具打开。某次回答的获取及引用记录从聊天回答独立打开，旧 `answerId` 链接保留弹窗入口；来源范围在研究简报里设置。原功能及数据不删除。

### 实现范围

- 迁移 128 保存 `literature_extractions`、`literature_content_blocks`、`literature_block_links`。
- 原文件 SHA-256、固定解析配置和模型包版本绑定一个解析版本；重复请求复用，失败可重试，完成快照/块/链接禁止修改。新配置产生新解析版本，旧引用不迁移到新快照。
- 当前解析器是 Docling 2.126.0 / docling-ibm-models 4.0.2，运行于统一 `autoresearch` Python 3.11 环境。保留完整结构化 JSON，不依赖 Markdown 导出保留脚注。
- 新任务使用 `cuda-mps-cpu-v1` 自动设备策略：检测 CUDA、Apple MPS 的可用性并执行小运算探测，优先 CUDA，其次 MPS，最后 CPU。已完成的 CPU 解析可复用，不因设备策略变化强制重跑。
- 正文、章节、图、表、公式、图注、脚注与页眉页脚分开。图注和脚注使用原生关联，正文交叉引用仅在目标唯一时关联，歧义或未找到的目标明确记录。
- 表格结构和公式 LaTeX 标注为派生、未核验；不会把估计数值、化学识别或图片描述写成作者原文。
- 新任务先提取正文、图表和公式原图，`formula:false` 暂停耗时的公式模型转写。公式保留原页区域并标记 `formula-transcription-deferred`，不把原始乱码当作 LaTeX。自动补充公式转写尚未接入。旧的完整公式解析快照仍可复用，不强制重跑。
- 图、表和公式区域裁剪为单独 PNG，校验哈希；保存物理页、区域、原生坐标和页面几何。支持块的多个页定位器，单元格的唯一页区域可归一化。
- 内容目前使用**区域定位**，不伪造 PDF.js 原页文字的精确字符偏移。解析器正文及原始 PDF.js 文字并存。旋转页的定位适配尚未验收，会记录位置问题而非声称精确裁剪成功。
- 质量检查目前是有限规则：图无图注、位置缺失/异常、原区域图像缺失、空表格、低文字页、控制字符及典型温度符号异常。这些不是全面化学正确性验证。
- 发现问题时建议 OCR、MinerU 或视觉复核。本版**不自动调用第二解析器**，也不自动批准提取结果；MinerU 仍是已安装并实测的候选补充工具。

### 运行配置

`AUTO_R_ENABLE_DOCUMENT_STRUCTURE=true` 启用一个后台处理槽位；`AUTO_R_PYTHON_EXECUTABLE` 使用现有 autoresearch 解释器。`AUTO_R_DOCLING_MODEL_CACHE` 指向预先下载的本地 Hugging Face 模型缓存（建议 `/Users/Shared/AutoR/docling/cache`）。

Worker 使用最小环境、Docling 禁用远程文档服务、Hugging Face/Transformers 离线模式。不会在导入时下载模型或发送论文到外部解析服务。它是有超时和输出限制的本地子进程，**不是 Advanced ProcessSandbox 的受控 Worker 执行回执**；不混用二者的安全证明。

每篇最多 200 页、15 分钟；输出 JSON 上限 64 MB，完成后校验图像资产合计不超过 128 MB。解析任务租约为 20 分钟，服务中断标为失败可重试，失联租约到期后恢复。新旧版本和不同尝试的输出目录分离，晚到结果不能覆盖新任务。

自动设备策略在独立子进程运行所选设备；GPU 内存不足或不支持的模型/算子会在干净 CPU 子进程重试一次，总超时仍是 15 分钟。损坏 PDF、缺少模型等非设备错误不通过 GPU 回退掩盖。取消/超时会结束整个解析进程组，避免子进程继续占用 GPU。

迁移 131 在进度中保存选择的设备、可观测到的模型阶段设备和 CPU 回退原因；完成结果也保留该回执。当前固定 Docling 版本的表格模型会将 MPS 改为 CPU，公式模型明确不支持 MPS。原含公式转写配置在一篇 9 页竹炭催化论文上回退 CPU 并触发 15 分钟超时；暂缓公式转写后的同篇对照成功完成，回执为版面 MPS、表格 CPU，保留 13 个原图区域。不能声称所有识别阶段均使用 GPU，也不能据一次试验承诺所有论文的耗时。CUDA 分支有策略测试，但本机无 NVIDIA 设备，CUDA 实机性能尚未验证。

派生文件存放在配置上传根目录的 `structure/<extraction>/<attempt>/` 下。临时源文件副本在任务结束时删除；原始 PDF 保留在原文献库。成功或失败尝试的其余派生文件暂保留以便排错，自动回收策略尚未实现，不应手动删除被引用的版本。

### 验证与后续

已验证跨页块、父子/图注/脚注关系、未解析引用、坐标转换、错误坐标拒绝、派生公式状态、表格原始值保留、项目隔离、去重、过期租约、完成快照不可变，以及查看器的表格/问题/原页链接和窄屏布局。

本地真实论文 `10.1016/j.cclet.2011.09.016` 经后台完整解析：4 页、109 块、2 表、2 图像对象、7 条待核对问题。它验证从现有文件到后台解析、结构保存及区域资产读取的路径，不能代表其他版式均正确。

2026-09-09：`10.1016/j.enconman.2016.02.027` 的新后台重试从领取到结构保存耗时约 9.9 秒，输出 9 页、455 块、2 表、10 图像对象、1 公式，并生成 74 个切片。24 项结构待核对问题保留，公式仅保留原图；该耗时不代表含公式转写的相同工作量或其他论文的性能。验证还包括数据库取消/过期结果拒绝/重试/完成切片保留，以及隔离浏览器里的单篇与整批终止。

迁移 129 已接入[可追溯切片](literature-document-model.md#source-mapped-chunks)：新的结构完成后自动生成，旧解析可从预览入口生成，精确对应保存的解析文字。尚待实现：原 PDF 文字对齐与清理字符映射、跨页表格语义合并、可靠的多子图/Scheme 识别、质量触发的补充解析、精确 PDF 引用高亮与阅读回执、混合索引，以及聊天统一检索。参见[设计基线](literature-document-model.md)。

## Source-mapped chunks

已接入来源映射、切片保存和预览；“分析已导入文献”已通过关键词检索使用这些切片，见[分阶段分析](literature-document-model.md#staged-literature-analysis)。尚未建立向量索引，其他聊天检索入口仍保留原有流程。

### 使用方式

“文献与来源”或“功能 → 下载与导入 → 文献结构解析”，展开已完成解析的论文，在“可追溯切片”查看或生成片段。新的后台结构解析成功后自动生成切片；已有解析可点击生成，不重新运行 Docling。

预览显示切片文本、类型、token 数、来源入口、原页链接和原始图像。点击来源，显示对应解析文字及所选范围的高亮。当前映射**精确到已保存的解析文字**；定位回 PDF 使用块/单元格的区域与物理页号，不声称已完成 PDF.js 原文字层的字符对齐或 PDF 精确高亮。

### 数据与身份

迁移 129 新增：

- `literature_text_representations`：不可修改的块文字、表格单元格或公式转写；绑定解析版本、块/Annotation/Cell ID、文本哈希、原页位置和产生方式。
- `literature_chunk_sets`：绑定解析快照、输出哈希、完整切片配置和配置哈希的一次构建；并发请求复用，事务内原子发布。
- `literature_chunks`：检索文本、成员和上下文成员、文本拼接分段、token 数、问题标记和后续检索资格。

每个成员包含 `representationId / blockId / annotationId / cellId / startUtf16 / endUtf16 / textHash / exactText / locators`。构建时验证 `source.slice(start, end) === exactText`；中文和代理对字符不会因拆分而丢失。拼接的章节前缀和表格行列提示分别标记，不能视作作者的连续原话。

重新切片产生新 set/chunk ID，确定解析快照中的 source representation ID 保持稳定。API 每次读取重新检查当前 Project 对原文献的有效关联；跨项目无法通过 ID 读取原文或切片。历史 PDF.js 页引用不变。

### 首版规则

- 正文以段落和章节边界为先，同一章节的短段落可以合并。目标 500 tokens、上限 800 tokens；超长段落优先在句界拆分，再退到空白或 Unicode 安全边界。只有完整尾句且不超过 60 tokens 时才重叠。
- 使用本地 `js-tiktoken 1.0.21 / cl100k_base` 计算实际 token 数，包含章节前缀和补充上下文。这是评测试行配置，不意味着未来嵌入模型必须使用同一个 tokenizer；更换时应产生新 profile。
- 页眉页脚和已识别参考文献条目不进入正文证据切片。来源解析未识别出的文献条目仍需要后续质量检查，不能假装已完整过滤。
- 表格按完整行分组，重复携带已关联表题、脚注及表头。成员保留行列和 Cell ID，合并单元格向后续覆盖行补带来源。空白保留为空；`<1`、`n.d.` 不转换为 0。
- 整行加上下文超过上限时保留完整对象，标记超长、暂不用于检索；不静默截断表头、脚注或化学条件。表头缺少角色信息时首行作为保守上下文，后续仍需解析质量核验。
- 图、Scheme 和公式保留对象、原图与图注关系。LaTeX 是未核验派生表示；没有图注或可检索文字的图像保持可查看，但不假装可被文本检索命中。不会自动生成图片描述。

`eligible` 只表示存在文字、长度符合 profile 且有来源区域，**不表示科学信息已核验**。源解析问题仍随切片保留，后续检索应显式处理这些质量状态。

### 首轮验证与后续

测试覆盖长段落全文字符保留、中英文/符号、章节隔离、来源区间、表头/脚注重复、超长原子对象不截断、图片/公式身份、重复构建、不可变性和跨项目拒绝。浏览器检查包括生成入口、来源高亮、原页链接和窄屏预览。

现有离子液体论文 `10.1016/j.cclet.2011.09.016` 从已保存的 4 页结构生成 29 个切片、232 个文字表示，逐一验证了 251 个来源成员范围。两张表产生 4 个行组切片，均保留分离收率脚注。27 个切片满足长度和定位条件，2 个图像对象缺少可检索文字。解析质量问题保持未核验，未自动修正温度符号等识别错误。

下一步：补充跨页表格和双栏真实样本验收，处理解析失败的回溯与精确 PDF 文字映射；再评测嵌入模型、关键词/向量融合和重排序，接入聊天的真实检索回执。切片不等于已建索引，索引不等于模型已读。

## Staged literature analysis

2026-09-10：实现 `imported-chunks-v1`。界面 `sourceMode=imported` 和普通聊天中经过意图原文校验的 `materialScope=papers / retrievalScope=project` 均进入同一流程，不依赖某一句话。普通聊天复用已经完成的语义规划，不重复付费规划；指定 PDF 附件时只分析所选文献，混合数据或图片仍使用原分析流程。任务断点保留路由结果，恢复时不重复分类。

### 数据流

`body-selection-v2` 修复了空查询按文档顺序读取的问题：复用的规划若没有有效本地检索词，会进行一次限额内的关键词补全。禁止联网不影响本地查询。补全后仍无有效词则停止并明确报错，检索接口也独立拒绝空查询，不伪装成已完成检索。

每篇先检查最多 128 个按关键词与文本量排序的候选，再挑选正文候选；可明确识别的出版网址、期刊页眉、日期、关键词表、作者/单位、单独题名等不进入证据分析。含正文的混合块、短实验结果和表格保留，不按字数一刀切。此规则是保守的启发式筛选，不是完整的版面分类；原 PDF、解析块和切片均未修改，预览中的装饰图隐藏仍是另一项工作。

有限额度内先给每篇预留一个完整正文片段，再增加额外片段。每批要求逐篇给出相关性、原因、可核对原句与建议补读章节；“未提取科学事实”不能被当作“不相关”。不相关的判断须有原句支撑。记录区分：已形成判断、片段不足、模型未返回可核对判断、需解析、需切片、未检索到正文，以及本轮额度/范围内未读。

对片段不足或判断缺失者，额度允许时最多追加一批方法/结果导向的本地检索，并排除已经分析过的 chunk ID。即使本轮没有提取到科学事实也可补读。额度不足时保留报告并列出未完成文献；不会循环重读同一批，也不会自动提高额度。检索诊断和逐篇状态保存在任务记录中，新的阶段键隔离旧的页眉批次缓存，已付费调用仍累计记账。

报告使用结构化的逐篇相关性、缺口和补读建议响应，再结合已校验原句生成“本次阅读范围 → 逐篇相关性 → 支持／相反信息 → 类比背景 → 待核对事项”。不以“结论”开头，不把片段未检索到的内容解释为整篇文献不存在。未形成判断和未纳入阅读的论文分别标记。已有回答的原始正文不回写，新的报告使用此结构。

2026-09-10 输出质量修复：任务执行使用完整私有证据状态，网页仍使用精简 DTO；取消和再次整理保留证据断点，进度更新不因缺少该字段而抹掉原文。真实数据库回归覆盖领取任务、取消整理、再次领取、无模型汇编及引用页码恢复。

每批最多 6 篇，优先完成每篇判断再增加第二条事实。新版证据记录要求写出对应命题及证据性质（本研究结果／转述前人／背景／待核对）；旧记录没有命题时不把旧 stance 自动解释为支持或反对。最终报告显示已判定／待判定／未读数量，逐篇段落不再重复实验建议，补读建议改为结构化的文献 ID、章节、核查目标并显示题名；展示时不按固定字符数切断句子。纯参考文献条目块保守排除，混合正文保留。以上不保证模型判断本身正确，也没有重新生成历史答案。

汇总笔记按论文轮流选取证据，而非按保存顺序截取前 3,000 tokens。模型输入使用限长摘要和明确标记的短引预览，原始完整引句仍保留供引用展示；避免单篇的多条记录挤掉后面论文的证据。

引用的内部 S 编号仍作为数据绑定键；正文和引用按钮显示“文献序号＋物理页码”，悬停可见题名。点击先加载该项目、该回答保存的引句和分析解释，可展开前后文或原 PDF。旧记录有证据 notebook 时也可取回原句；没有引句时明确只展示已保存的上下文。PDF 黄色框仅标注原文段落/单元格区域，不声称逐字定位。上下文中的高亮对应保存的原文字符串。

1. 规划仅带当前问题、精简简报和文献目录，不发送历史全文、长回答和全部研究状态。简报保留约束、对象及依据标签；截短明确标记。
2. PostgreSQL 关键词检索限定当前项目有效关联、文件哈希对应的完成解析与最新切片集。英文词形检索配合每篇候选上限和篇间均衡；零匹配候选只用于初筛，不视为相关性证据。尚未接入向量检索。
3. 本地 tokenizer 控制批次大小，保留完整切片、表头、页码与出处。模型提取支持、相反及背景证据；每条结果须引用本批 source ID，短引必须逐字出现在原切片中。
4. 原文、chunk/extraction ID、页码和提取结论构成证据记录。缺口检查与最终整理合并为一次模型请求，只带有限证据记录。先按缺失判断或证据维度决定是否补查一批，不再单独调用模型进行覆盖检查。最终整理限时 45 秒；提供方超时或不可用时直接汇编已完成判断和可核对证据，并注明缺口检查未完成。用户取消仍然停止，已发出但结果未知的请求继续预留用量，不自动重发。
5. 最终引用限于实际提取且进入报告上下文的来源；阅读统计仅计本次分析切片所涉及的页码，不复用历史 225 页计数，不代表逐篇完整阅读。

原文对齐不等于自动证明科学结论正确。纯图片仍无法被文本检索；装饰图分类、向量/图检索、跨页引用精确高亮仍待实现。

### 预算与恢复

“整理已保留结果”直接在本地汇编阅读记录、已有判断和文献清单，即使还有模型额度也不再发起整理请求。

#### 并发与限流

`AUTO_R_LITERATURE_BATCH_CONCURRENCY` 控制初始文献批次上限，默认 4，可设 1–16；不是固定两批。`AUTO_R_CHAT_PROVIDER_CONCURRENCY` 默认 4，限制同一 API 进程中聊天/监督模型对同一提供方的在途请求。`AUTO_R_PROVIDER_CONCURRENCY_LIMITS` 可用 profile ID 设置覆盖值，例如本地模型设 1、远程提供方设 8。多 API 实例不共享这个内存限流器。

实际模型请求还受数据库中共享的 Provider Circuit 容量限制（初始策略为 2）。本地批次上限不覆盖该限制：遇到容量已满或半开探测占用时，等待空位，支持取消，最长等待 5 分钟。排队不新增模型调用或 token 用量；超时保留已完成批次供重试。真正的熔断与容量排队分别处理，避免把正常背压报告成整轮模型故障。

每次派发前同步预留完整请求估算和调用名额，并保留最终报告额度。按可能未命中缓存估算，拿到真实 usage 后结算；预留不足的批次等本组完成再判断。各批独立执行，完成结果按原始批次顺序合并，不能由响应快慢改变引用与证据顺序。页面显示批次完成数、在处理批次及配置上限。

提供方明确拒绝的 HTTP 429 最多重试两次，遵守 Retry-After，并降低并发；单次冷却超过一分钟时停止本任务内重试，保留已有结果。其他未知执行结果不自动重发。每次模型完成后以当前租约保存执行断点，失败任务保留成功批次。服务意外中断留下在途记录时需明确重试，未知用量按原预留量暂占额度，防止把未确认请求当作零消耗。

字段长度在输出 schema 中约束，相关性判断可引用同一批已经核验的事实原句，避免再次生成相同长引文。最终一步只生成短缺口和补读建议，全文与已经完成的逐篇解释由系统复用。

普通聊天的规划仅带当前请求、精简简报、有限目录和近期上下文。按 token 大小优先去掉旧历史和重复目录，保留当前用户要求及简报。当前项目离线测得规划正文 4,842 tokens，加 schema 及历史提供方开销约 10,033；这是离线估算，不是新一轮实测费用或延迟。

请求前用本地 tokenizer 估算上下文和 schema，再加输出预算与服务端额外输入余量；实际返回用量是最终记账依据。报告预留额度、批次数和模型调用上限同时受控。

额度建议按下一次请求估算、报告预留和约 10% 请求余量计算，不再默认把单次及累计额度全部翻倍；仅累计额度不足时不会强行提高单次上限。

已完成模型结果和检索观察保存在任务断点，恢复时复用并累计原消耗。此复用是同任务恢复，不是任意不同问题间复用研究结论。旧暂停任务若属于已导入文献分析、已有规划且预算足够，可选择“按新流程继续 · 不增加额度”；不提高单次/累计额度，不保证所有语料均可在剩余额度内完成。已终止任务不自动恢复。

新任务记录 `budget.accounting=uncached-input-output-v1`：完整输入和输出仍用于单次上下文检查，累计新增额度只扣 `input - reported cache reads + output`。缓存写入包含在新输入内；缓存读取计数缺失或异常则不扣减。原始总量、已报告缓存读取和扣除的新增额度分别展示。服务端预检不预测下一次缓存命中，按可能未命中的输入预留；实际回执才释放未使用额度。调用次数限制仍有效。

不配置美元费率，不将新增 token 换算成费用，也不宣称缓存读取免费。本地模型无缓存回执时照常计入输入。旧任务不追溯改变统计方式；恢复和结束报告使用任务保存的同一口径。

### KV 与前缀缓存

模型计算在提供方，客户端不能直接管理其 GPU KV cache。固定前缀确定性序列化，结构化输出 schema 稳定，cache key 绑定项目/阶段配置；变化批次和问题放后面。前缀不含时间戳或增长的历史，不填充无用文字凑缓存长度。

显式断点由 `AUTO_R_ENABLE_EXPLICIT_PROMPT_CACHE=true` 选择启用，默认关闭，须先验证当前 Responses 提供方兼容性。不开扩展仍分离固定前缀并传递 `prompt_cache_key`。`input_tokens_details.cached_tokens` 原样进入活动记录；缺失显示“未报告”。缓存 tokens 仍计入原始总输入及单次上下文检查，但不扣新任务的累计新增额度。

依据：[OpenAI Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)。缓存键不保证命中；最小长度、断点和保留行为由模型/提供方决定。本次真实项目探针被自动审批拒绝，实际缓存命中尚未验证。本地请求结构及模拟 usage 测试不构成真实费用节省证明。

### 验证边界

使用真实项目切片做本地离线演练，模型输出为占位，不回写原任务。最终规划上下文 3,029 tokens，加 schema 与历史观察的服务端开销估计输入 7,477；旧规划实际输入 48,866。演练选取 25 篇文献的 30 页相关片段，分为四批，另有一篇没有进入本次选择；不能声称覆盖全部研究。此比较不是新模型调用的实测计费，完整任务费用和缓存命中仍未实测。

测试覆盖项目隔离、排除已读切片、篇间均衡、原文对齐、旧规划复用、预算不增加的切换、稳定前缀与缓存用量。报告质量、真实缓存命中率、向量召回效果仍需后续真实评估。

正文修复离线验收：现有 26 篇文献均有正文候选，15,000-token 选取额度内覆盖了 26 篇、26 个完整片段；此次选择没有仅含出版信息的条目，也没有不足 180 字符的条目。示例包括竹炭催化论文第 6 页的用量实验和失活论文第 8 页的循环后酸位变化。没有因此新增模型分析或重写旧报告。

## Knowledge cards and reaction pairing

Knowledge cards include `observations` with version `source-observations-v8`.
The operation-wording filter distinguishes magnetic stirring, magnetic separation,
filtration, centrifugation, washing, drying and distillation. Each mention retains
its exact quote and offsets; assertion status is not assessed and the target is
unresolved. Negated, hypothetical and cited wording can still contain these words
and is not converted into a performed operation. These mentions do not establish
catalyst recovery or an experiment assignment. Analytical method labels remain
separate. The current local corpus has 312 mapped mentions and 66 candidate entries;
mention counts are coverage diagnostics, not scientific accuracy or executed steps.
This is an initial structured-excerpt layer implemented with bounded local rules,
not a complete semantic extractor. Each record binds document/extraction/set/chunk
identity, an exact quote range and source pages. Quantities retain their raw value
and unit without normalization or assignment to an experiment. Isolated yield,
analytical yield, unspecified yield, conversion and selectivity remain distinct.
Prediction/measurement co-occurrence is marked mixed, not resolved by nearest
number. Entity mentions retain chemical class while experimental role is unresolved.

The `chemical-role` category preserves explicit passive source statements such
as a named material being "used as a catalyst". Each `roleStatements` item keeps
the literal subject, stated role, quote and UTF-16 offsets within the observation
quote. Analytical, reaction, mixed and unresolved usage contexts remain separate.
These are unreviewed grammatical source claims: they do not resolve a molecular
identity, assign a reaction pair or populate an experimental outcome. Negated or
hypothetical prefixes, unresolved pronouns and dangling list fragments are withheld.
The knowledge card offers a chemical-role filter with original page links. Other
wording, active voice, cross-sentence subjects and image-only identities still
require further extraction and review.

Explicit source phrases can mark this-study, cited-work or mixed origin; otherwise
origin stays unclear. A passive phrase such as "studied by single-factor experiments"
is not a cited author. A methodological citation at the end of a sentence does not
automatically make that measurement a previous study's result. Table excerpts keep
separate row/cell identities and source header/footnote context; no table value is
guessed to belong to a catalyst or substrate. Every record remains unreviewed with
`experimentId: null`, and none is a project experiment observation.

New chunk builds generate these observations. Reading an older card upgrades it
locally, and the maintenance loop refreshes up to eight active old documents per
tick without a model call or PDF reparse. Version changes rebuild derivatives from
source chunks; historical source records remain accessible. Records are capped at
300 per paper and omissions are reported. Exact repeated excerpts are deduplicated;
this is not experiment deduplication. `scripts/audit-semantic-cards.mjs PROJECT_ID`
checks quote/page/cell mappings; `--refresh` republishes rebuilt derivative cards.

The first local audit produced 758 records in 26 papers (73 table excerpts), with
zero source mapping failures. It left 743 origins unclear, four cited, ten explicitly
this-study and one mixed. These are rule labels, not scientific accuracy metrics.
Broad semantic experiment linkage, catalyst/solvent extraction, compound-number
mapping and independently reviewed acceptance remain T06 work. Bounded source
associations and manual correction/retraction are described below.

### Evaluation reference curation

CLI retrieval reports embed the exact reference suite and its hash, plus a
content-addressed corpus snapshot under the adjacent `input-corpora` directory.
Identical inputs reuse the same snapshot; new snapshots are written completely
before publication. Keep this directory with the reports when archiving them.
`scripts/replay-paper-retrieval.mjs ORIGINAL_REPORT_JSON` re-evaluates retained
inputs using current code without database or model calls. It verifies reference
and corpus hashes, rejects paths outside the archive and reports whether the case
results match, excluding elapsed time. Reproducing a result does not establish its
scientific correctness; old reports without retained inputs are not guessed.

Evaluation preparation preserves explicit relevant and irrelevant labels and uses
document IDs before title matching. Original-page review notes remain attached to
the reference without being promoted to authenticated researcher approval. A
partially judged corpus reports known negative candidate counts and ranks alongside
known-positive and unjudged metrics; a retrieved negative candidate is not by
itself a falsely confirmed answer. CLI reports retain execution-code hashes and
reject code changes during scoring. Full precision/recall and independent acceptance
remain unavailable without the required complete reviewed reference set.
Automatic quality policy v2 requires positive recall only for cases that actually
contain positive references. Known negative candidates trigger a check separately
from false relation confirmations. Negative-only cases with no retrieved negative
can pass their known control without implying full-corpus accuracy. The quality
page shows negative and unjudged candidate counts when recorded; missing historical
metrics are not displayed as zero. The policy version invalidates older cached
checks while preserving their history.
Policy v3 additionally rechecks complete quotation coverage using the same rules
as source-bound claims. Overlap with one mapped segment cannot validate unmapped
words elsewhere in the quote. Offline review pages carry the same source-location
functions; metadata-backed structural labels are permitted but cannot stand alone
as original evidence. Earlier cached checks are retained as history and refreshed.
`prepare-paper-regression.mjs` accepts an optional third argument containing
`caseId` and additional `annotations`. Additions require explicit document IDs,
quotes, pages and relevance labels; they cannot overwrite existing judgments.
The new output preserves `original-suite.json`, the derived `parent-suite.json`
and `reference-additions.json`, and remains development-used after freezing.

### Model-assisted role drafts and versioned review

Topic keyword fallback retains up to three equally ranked excerpt windows per
paper within its existing total token allowance. Each window keeps its own chunk
and page identity; matching one paper does not imply reading every excerpt. The
complete operation terms also match vocabulary variants such as centrifugation /
centrifuged and filtration / filtered. Equivalent operation terms count once;
compound terms such as “not filtration” are not reduced to a positive operation.
This is candidate matching, not an assertion that an operation was performed. The
first window remains the primary source, and model-validated quotations can bind
to any uniquely matching retained unit. Overview and reaction-pair paths preserve
their own selection policies.
Hybrid context assembly (`source-context-v3`) carries these additional windows
forward after checking their current document, chunk set and exact text. A valid
window may come from the same document's current context even when its primary
keyword hit is outside the fused pool. Foreign, stale or explicitly ineligible
rows are excluded. Canonical source pages replace supplied window page hints;
existing per-paper unit and token limits remain enforced.

`source-observations-v8` recognizes sentence boundaries while preserving complete,
balanced parenthesized material labels; truncated or mismatched labels are withheld.

The literature source graph (`literature-source-graph-v10`) also projects
explicit grammatical role claims directly from current paragraph/list text. Each
claim has its own source occurrence, usage context and unresolved identity and
experiment assignment; it is never merged into a verified chemical reaction.
Role-source paths retain exact quotes and are revalidated with the graph hash.
The graph also loads the latest accepted review of each persisted model-role
draft, only while its original context is current and available. Corrections,
negation, usage context and cited-work attribution are retained as interpretations
beside the raw source. Rejected or stale reviews are omitted from current graph
claims; prior histories remain stored. Review changes invalidate bound graph
results. A shared review lock covers final graph validation. Returned role context
is bounded to 32 claims per source, with an explicit omitted count; graph loading
rejects scopes above 2,000 accepted claims instead of silently truncating them.
For explicit role queries, a fully matching role wins equal seed scores over a
paragraph containing the same terms. Partial matches receive no such preference;
chemical-name scope restrictions remain enforced.
When `AUTO_R_ENABLE_WORKSPACE_SOURCE_GRAPH` is empty or unset, chat can automatically
select the graph channel if the scoped project has a current accepted role-entry
review. This mode seeds only explicitly associated roles and revalidates their
original sources during retrieval/publication. It cannot fall back to unreviewed
graph seeds. Explicit `false` disables automatic selection; `true` opts into the
broader source graph. A cheap review lookup checks the current role-policy version
and latest parsed chunk set before selecting the possible channel; it does not
by itself attest original-file availability. Stale source bindings produce no current
reviewed path. Agentic checkpoints retain the graph mode and reject a changed mode
on resume. Broader graph quality acceptance remains separate.
Entry-only retrieval excludes unassigned role leaves from its traversal budget.
Researcher-linked roles can seed a walk, including queries anchored to a matching
chemical name. Such a walk must traverse the assigned entry before returning its
sources and cannot enter another entry through a shared note. Returned role
context includes the original role quotation as well as the selected entry scope;
role text and result text remain distinct sources.
Source validation covers complete quotations. Generated section and table-position
labels are accepted only when their structural metadata matches, and returned as
`generatedContext`; they cannot supply an original chemical subject or mention.

`semantic-role-drafts-v3` provides a bounded model context and source validator for
up to 12 excerpts / 30,000 source characters. Drafts distinguish reaction,
analytical and workup contexts; affirmed, negated and hypothetical statements;
and current-study versus cited-work attribution. Exact subject/quote locations
and source hashes are retained. Complete chemical-name matching avoids counting
the letters in methanol as a second ethanol mention, and rejects shortening a
labelled analogue to its unlabelled parent. Molecular identity and experiment
assignment remain unresolved, and every draft is unreviewed.
The v3 instructions explicitly recognize authors' first-person statements as
this-study cues, while keeping quotations attributed to other authors separate.
An eight-case synthetic challenge first passed 5/8 because three first-person
statements were labeled unclear. The corrected instruction passes that same 8/8
and the original development 8/8, with original inputs and failures retained.
Once used for this correction, the challenge is development-used, not an
independent acceptance set.

The configured-provider development check uses eight synthetic scenarios in
`tests/fixtures/semantic-role-cases.json`. The first run passed six and exposed
origin overclaiming plus the substring-validator defect. After correcting those
issues, `semantic-role-provider-xlCLuy` passes eight; its code hashes match the
frozen input and `semantic-role-replay-55pwA1` reproduces the scoring without a
model call. This is not an independent corpus benchmark.

Knowledge cards now expose on-demand model-role generation from selected current
source excerpts (up to 12 / 30,000 characters, from the first 100 eligible excerpts).
Migration 171 retains immutable inputs, source snapshots, safe decoded model
output, usage receipts and terminal states. Refresh restores tasks; cancellation
and shutdown preserve history without automatic retry. Researchers can correct
classifications and accept or reject roles with a reason and explicit confirmation.
Reviews are append-only and apply only to current sources. Historical source
snapshots remain readable. Generation and review create no formal experiments or
results. `source-observations-v8` remains the automatic card extraction path.

### Literature experiment associations and researcher changes

`role-entry-binding-v1` is the policy for explicitly linking an already
reviewed role to an active source experiment entry in the same document/version.
It freezes both source quotes, the role review and entry classification versions,
and preserves negated or hypothetical assertions. A binding never establishes a
molecular identity or creates a formal experiment. Changes to either review,
entry status, source quote or page invalidate its current use. Returned snapshots
are detached from mutable inputs. Migration 172 stores append-only association
reviews, including removal records. Within a role's review panel, the researcher
selects a source entry, reads its quoted evidence, supplies a reason and explicitly
confirms the change. The confirmation binds the displayed review/entry versions;
conflicts retain edits but require renewed confirmation. The API checks project,
document and active source scope under the same review locks used for graph checks.
Current associations appear as researcher-linked source interpretations in the
optional graph; invalidated associations remain readable as history. No project
experiment, measurement or resolved molecular identity is created by this workflow.

`literature-experiment-bindings-v5` adds `observations.experiments`, separate from
the original observation records. Table fields require one identifiable first-row
header for the same column and block, preserving exact row/cell values. Only rows
with both a result and a condition/material field become candidates. Reuse-cycle
headers are distinct from catalyst identities. Multi-value or otherwise unresolved
numeric layouts are withheld and recorded in `bindingIssues`; raw tables remain.
Header temperature encodings are not silently repaired. Alphabetic footnotes are
applied only through the explicit scope rules below.

`explicit-table-footnotes-v2` uses retained header/cell text and linked notes. A
unique definition such as `b Isolated yield based on benzoic acid.` refines a yield
field only when its column header, cell, row entry or table caption explicitly
carries `b`. Each link stores the marker quote, target field IDs, scope and exact
note text/pages. A column note does not modify unrelated columns; a cited-work
note does not affect unmarked rows merely because it appears below the table.
Reuse markers are retained as notices, without assuming all catalysts are fresh.

Absent, conflicting or concatenated definitions remain unresolved. Negations,
multiple yield bases and contradictions with a conversion/selectivity header do
not overwrite the original classification. Names, units, bibliography brackets
and plain numbers do not establish markers. Alphabetic markers use explicit
retained text; numeric row markers require the geometry checks below. Lost
typography and scanned markers remain unresolved. Unchanged entries retain review fingerprints; changed
source-linked interpretations retain old manual changes as history rather than
silently applying them to the new interpretation.

The 26-paper audit found 49 scoped links across 22 entries (column/table notes
repeat per entry), 22 isolated-yield refinements, one cited row and four reuse rows.
Thirteen marker applications remained unresolved. Marker, note, field and page
links passed exact source checks; these are not independently measured scientific
accuracy metrics. `scripts/audit-table-footnotes.mjs PROJECT_ID` performs a read-only
rebuild/audit.

`native-superscript-footnotes-v1` handles the limited case of a numeric marker beside
a row identifier in a natively recovered table. The header must identify Entry,
Run or No.; the main glyphs must form an integer identifier. The marker must be
smaller, raised and immediately beside that identifier according to retained PDF
item coordinates. Chemical subscripts, charges, ordinary baseline numbers and
markers elsewhere in the table do not qualify. Existing repaired-table annotations
provide the native items; no new OCR call is required for this step.

A note must lie directly below that table on the same page with overlapping
horizontal extent; a competing nearby table blocks assignment. The numeric
definition must have a complete sentence and an exact retained source excerpt
whose original block matches the note block. The table value and note remain
separate evidence units, with independent chunk/range/page provenance. A matching
number without both geometry and retained note evidence remains unresolved. The
new source fingerprint covers the additional note, so old manual changes are not
silently reapplied to changed evidence.

The real NBS example uses the superscript 3 beside Entry 8 and the nearby note
about freshly dried methanol. Only row 8 receives this note; other rows and the
numeric values are unchanged. In the 26-paper audit, note-linked entries increased
from 22 to 23 and scoped links from 49 to 50; the previous isolated-yield, cited and
reuse interpretations were retained. This verifies one supported native example,
not general numeric-footnote or scanned-table accuracy.

The narrow prose path requires explicit this-study wording, one measurement type,
one percentage result and conditions in the same sentence. Predictions, ranges
and comparisons are excluded; adjacent sentences are never merged by this rule.
All generated entries remain unreviewed and `formalExperiment: false`. Their
source fingerprint covers original fields, qualifiers and source identity. This
grouping does not certify chemical identity, mechanism or full experimental scope.

Migration 142 stores append-only `literature_experiment_reviews`, scoped to project,
document, chunk set, entry and source fingerprint. `correct` accepts only a study
origin plus classifications for existing field IDs; it cannot change original
values or fabricate new source fields. `retract` and `restore` require reasons and
retain prior corrections. Expected versions reject stale/concurrent writes, while
request IDs make exact retries idempotent. Active project/program and current
document/set identity are rechecked transactionally before writing. Database
triggers reject direct review updates/deletes, with lifecycle cascade cleanup allowed.

Card reads apply matching review history over generated entries without changing
the stored automatic extraction. Rebuilding cards preserves human adjustments.
Reviews for changed sets/fingerprints remain in old-source history and are not
silently transferred. Retracted entries are excluded from the default entry list;
the user can show and restore them. This does not delete raw PDF/chunk evidence
or prohibit independent RAG reading of the original paper. Formal experiment
records, source text and chemical-pair verification are unaffected by classification
changes. Future consumers of derived entries must use current source fingerprints
and active status, never raw historical review rows.

The local 26-paper audit produced 52 candidates (51 table-row and one statement),
with zero raw source field/cell mapping failures and one withheld malformed row.
This is source-contract validation, not independent scientific acceptance.

### Explicit textual continuation and compound numbers

`explicit-continuation` is a narrow additional candidate type. It requires a
recognized phrase such as "Under these conditions" immediately after a condition
statement explicitly attributed to this study. Both statements must be contiguous
in one chunk and share one original parser block. The antecedent must contain
conditions without result percentages; the continuation must contain exactly one
measurement type and one percentage result. Predictions, comparisons, ranges,
cited contexts, intervening sentences and conflicting extra conditions do not bind.
Each field carries its own observation ID and exact source range; both original
sentences remain separate `evidenceUnits`. Review fingerprints cover both sources.
No cross-page or cross-block identity is inferred by this first rule.

`observations.compoundReferences` uses `explicit-compound-references-v1`. It records
explicit curated chemical names followed by parenthesized labels, such as benzoic
acid (1), and links later "compound 1" or "1 has been refluxed" references. Each
definition and reference has an exact source range and page list. The dictionary
boundary is intentional: image-only structures and unfamiliar names remain
unresolved. Table/Figure/Scheme/Entry numbers, bracketed citations, quantities and
number ranges do not establish identities. Conflicting name definitions or cited
research contexts remain unresolved; a linked name is still unreviewed and does
not establish experimental role, molecular structure or same-experiment chemistry.

The local 26-paper check found two definition records, one linked number reference
and other unsupported/unresolved references. The real link is the NBS paper's
"1 has been refluxed" to benzoic acid (1). No new explicit-continuation candidate
met the strict rule in this corpus; that path is validated by positive/negative
software fixtures only. Existing 52 candidate entries and source mappings remain.
These records are visible in the knowledge card; raw RAG and reaction-pair
verification are not automatically expanded using unreviewed number aliases.

`source-card-v3` is generated alongside source-mapped chunks and stored under their
immutable chunk-set ID. It contains extractive lead text, source units, a chemical
entity index, and explicit acid/alcohol reaction statements with roles, origin and
verbatim evidence, numeric chunk order and source segments. The earlier chunk-build
path omitted `ordinal` when constructing cards, causing equivalent passages to be
selected by chunk hashes rather than document order. Existing v1/v2 cards upgrade
locally from saved chunks without re-parsing or model
calls. All extracted relations remain unreviewed; the card is not an exhaustive
interpretation of every experiment or substrate in the full paper.

T05 uses document identity, physical source position, ordinal and text for tied
retrieval scores, keeping regenerated set IDs out of tie ordering. Topic context
assembly preserves separate units and source mappings; table headers and footnotes
stay in their original table unit. Adjacency never confirms an experimental relation.
`scripts/evaluate-evidence-context.mjs PROJECT_ID` compares stable fusion alone,
fusion with context, and query-term coverage with context against the same captured
channels. Five existing development queries recovered their known top-five evidence
in the last configuration; the calibration paper ranked first. These partial labels
do not establish full recall, precision or learned-reranker quality.

An optional pinned Qwen3-Reranker-0.6B now scores full candidate title/section/text
on the local Python worker. Source text and IDs are fixed by retrieval, every
returned score must bind a unique candidate, and incomplete coverage falls back
to baseline selection. No model score can confirm same-experiment chemistry.
The local 24/48-candidate development comparison reached parity on known evidence
with extra latency, so the default remains rule-based. Broader independently
judged evaluation remains open; configuration and model files alone are not a
quality gate. See `python-runtime.md` for preparation and `chat-workspace.md` for
disabled, shadow and enabled behavior.

Specific queries now have two distinct stages. First, independently named chemical
entities and aliases retrieve candidates across sentences/source units. Known
simple pairs use a small explicit Chinese/English alias dictionary without a model
planning call. Compound words are kept intact; a concatenated legacy query such
as `benzoic acid ethanol` resolves to independent known names. Token boundaries
prevent ethanol matching methanol, and PDF whitespace/hyphenated line breaks are
handled while the original quotes remain unchanged. Unknown identities require a
structured entity plan; proposed aliases are not automatically validated identities.

Second, `reaction-pairs-v2` checks origin, requested roles and the relation between
participants. Narrow, explicit statements of a paper's own esterification of an
acid with an alcohol can be recognized locally. Other candidates receive bounded
structured review: participants, roles, source-unit IDs, exact evidence quotes,
this-study/cited/background origin and same-experiment/substrate-entry status.
Co-occurrence, distant unlinked passages, different table rows, washing/solvent use,
negation and cited work do not confirm a direct pair. Cross-page evidence retains
separate citations rather than fabricating one joined original quote. The model's
semantic decision remains unreviewed even when its quoted source is verified.

Selection covers up to twelve candidate papers and 7,000 source tokens, with at
most four complementary source units per paper. Confirmation uses batches of four
papers and a 45-second request deadline. If supplemental review fails, explicit
matches remain visible and other candidates remain pending. Zero-candidate retrieval
is reported as incomplete with diagnostic entity/alias information, not a successful
proof that the library contains no relevant paper.

Paper overviews summarize selected lead excerpts. Deep analyses continue through
the staged evidence workflow and can use broader project constraints. Fast routing
recognizes common Chinese/English identification and overview requests; ambiguous
references and status questions retain the existing contextual planning path.

Confirmation reuse requires the new validation version, entity/role specification,
source version and complete source-unit fingerprint. Simple known identity pairs
can reuse a result across wording variations. Other questions retain a question
hash. Old v1 co-occurrence confirmations cannot qualify. A changed file, new chunk
set, removed project link or archived document invalidates eligibility. The paper
detail exposes the card's entities and explicit reaction statements with page links.

The UI asks for local-only or online scope when a literature request lacks an
explicit scope and no choice has been made in this conversation. Local scope sets
`sourceMode=imported` and disables online execution. This controls literature
retrieval; the configured inference provider is a separate setting.

Local acceptance on the existing 26-paper library: four pair candidates retrieved,
two explicit this-study statements found (ionic-liquid paper p.2 and Green Catalysts
paper p.1), and two other candidates pending deeper review. The corpus produced two
source-backed acid/alcohol records. This is offline validation; full model-based
review of the remaining candidates was not run. Tests also exercise aliases,
cross-sentence/cross-page provenance, different table rows, cited work, negation,
source/version reuse and unavailable supplemental model review.

Follow-ups: broad compound identity coverage (salts/isomers/structures), named
compound-number mapping in tables and Schemes, cross-table header/footnote context,
manual relation corrections, held-out recall/precision evaluation and optional
embedding/reranking. Sparse extraction must not be mistaken for chemical absence.
## Unified keyword, dense and entity recall

`retrieveHybridChunks` is the shared current-chat retrieval entry. It obtains an
authorized current chunk snapshot, runs PostgreSQL keyword recall, local vector
recall and independent entity-alias recall in parallel, then checks every returned
identity/text/version against a fresh authorized snapshot. Each channel has a
bounded deadline. Scope-read failures remain blocking; a failed retrieval channel
does not remove the other channels' valid candidates.

The pure existing rank-fusion helper now also accepts an entity channel. The chat
adapter removes within-channel duplicates before applying equal-weight RRF with
constant 60. Candidate provenance records original/effective ranks, raw scores,
chunk/document/set IDs, fusion scores and the authorized scope hash. Background
body-coverage passages have no fabricated keyword or RRF vote. Cached current-chat
source selections are rechecked before model review; a changed source requests a
fresh query while retaining previous work.

`scripts/evaluate-hybrid-retrieval.mjs PROJECT_ID` compares the compatibility
interleave baseline and three preset RRF policies. RRF variants reuse identical
captured channel pools; the compatibility baseline retains its source-card selector.
In the five current development cases, equal-weight RRF at 60 preserved known
positive papers and quotes in Top-5. Keyword weight 2 and constant 10 each missed
one known deactivation case. This supports the initial default, not a claim of
global optimality or held-out accuracy. No PPT or remote answer generation is used.

## Current chunk-vector retrieval

### Local recovery of merged numeric table rows

Migration 143 stores `literature_table_repairs` independently of immutable original
blocks. `native-grid-image-check-v1` targets one-page, one-image tables with at
least three located headers and a cell containing many numbers. It does not claim
general table recognition. PDF.js extracts positioned native text; candidates use
consecutive row-number anchors within individual font layers and complete column
coverage. Small superscripts cannot become row anchors. At most three candidate
layers and 100 rows per candidate are considered.

macOS Vision checks separately cropped, enlarged numeric cells in the saved table
image. Every numeric data cell (excluding serial identifiers) must match native
text, with at least two numeric data cells per row on average. Serial identifiers
are validated by native sequential anchors, not OCR. Confidence alone never
resolves value differences. Exactly one accepted candidate is required; missing
columns, layer conflicts, uncertain OCR or unsupported platform preserve the
original table with a needs-review/unavailable record. Names, original headers,
footnote scope, merged cells and scientific interpretation remain unreviewed.

The source PDF hash and original image hash are checked before processing; current
document/extraction and project/program status are checked before publication.
Repairs are cached by original block hash and policy version. Accepted annotations
use distinct source/cell identities and a repair hash in the new chunk profile.
Rejected candidates never replace parser output. Original blocks, annotations,
representations and PDF files are retained. The chunk maintenance loop recovers a
missed post-publication rebuild; semantic cards and vector indexes follow the new
current set. Old source-bound reviews remain historical rather than being silently
transferred to a changed set.

The background loop scans active documents, runs one local repair at a time in
this process and backs off two minutes on transient errors. Each image-check
process has a 90-second limit. Finished outcomes are reused on subsequent scans;
new imports become eligible after their initial structure completes. Non-macOS
hosts retain an unavailable outcome for this policy, rather than installing a new
OCR environment or sending source images elsewhere.

In the first real case, the NBS table's 13-row text layer was rejected while the
15-row layer matched 44 visible numeric data cells, including `<10` and zeros.
Original table headers and names were retained without scientific normalization.
The resulting source audit covered 759 observations and 66 literature entries in
26 papers with no raw-source/cell mapping failures. This validates the bounded
repair contract for this case, not general table accuracy.

### Caption geometry and source-visual references

`source-visual-associations-v1` is a derived layer over immutable parser blocks and
links, applied after decoration filtering and before chunk preparation. Numbered
captions are matched to compatible figure/table/scheme regions on the same page
with substantial horizontal overlap and a bounded vertical gap. Figures favor
captions below; tables favor captions above. Near-tied candidates remain ambiguous.
An explicit parser link is retained as `parser-unverified` only when source geometry
is absent or the caption lies inside the target region; valid but incompatible
locations do not retain a known mismatching link. This is a heuristic source
association and still needs broader layout validation.

Resolved caption numbers support body references such as `Fig. 1a` to `Fig. 1`;
the subpanel letter is retained but the complete figure is shown. Duplicate figure
numbers across different targets remain unresolved. A chunk carries only references
whose complete original mention is within its source member range.
`source_objects.visualReferences` stores local target IDs, original image assets,
caption text and page lists separately from body retrieval text. An unresolved
reference carries no selected image. Referenced image content is not automatically
converted into scientific facts or sent to a vision model.

The chunk profile includes `visualAssociationPolicy`; the maintenance loop rebuilds
older sets and the existing index loop prepares current vectors. Repaired captions
can change figure/table context in a new set, but original representations and
historical citations remain. Existing source-bound manual adjustments stay in
history and are not silently transferred to a changed set. Run
`scripts/audit-visual-associations.mjs PROJECT_ID` to compare source mappings and
caption decisions without publishing changes.

The first 26-paper audit found 198 numbered captions, 31 changed associations and
16 unresolved captions. It found 732 reference occurrences, 534 resolved, with no
source-range validation failures. This measures internal link consistency, not
whole-corpus visual or scientific accuracy. Original-page spot checks include the
bamboo paper's FTIR and TG/XRD figures and the decanoic-acid kinetics plots.

Figure-contained labels are grouped by the versioned `contained-figure-labels-v1`
policy before paragraph merging. Short text blocks must fit a unique figure/scheme
region on every source page, allowing a small crop-edge tolerance. Captions,
tables/equations, long prose, invalid geometry and page-sized image regions are
not reassigned by this rule. Overlapping owners remain unresolved and are withheld
from retrieval. Numeric content outside figures is not discarded.

Exact label representations and locations remain in
`source_objects.visualTextMembers`, beside the original image, rather than in
`retrieval_text` or standalone paragraph chunks. This does not read curve values
or validate the figure's scientific meaning. Missing figure detection and mixed
body/figure parser blocks still require broader parser repair.

New imports use the policy automatically. A bounded background maintenance pass
upgrades older chunk profiles from saved successful extractions in active projects;
new sets and knowledge cards are published atomically, and failed documents retry
with backoff. Old sets remain available for historical source access. Current
retrieval selects the new set, and the existing local index loop prepares its
vectors. No PDF reparse or external model call is required for the regrouping.
The 2026-09-11 local upgrade retained all previously used source-text ranges across
26 papers and completed 1,490 current vectors. The hybrid development replay still
found ranking/context gaps: the external-calibration paper was eighth, and pair
queries covered only one of two annotated exact quotations despite retrieving both
known papers. All annotated passages remain available. Cleanup is not evidence of
improved overall retrieval accuracy; T05 evaluation remains open.

Migration 141 stores vectors keyed by chunk identity, complete input hash and a
profile hash binding model name/digest, dimensions, input format and query
instruction. Documents embed their title, section and full chunk text. Oversized
or unlocated source chunks remain excluded, never silently truncated. The local
Ollama adapter uses `truncate: false` and validates normalized vector dimensions.
For Qwen3, query instructions follow the [official model-card format](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B).

The configured `AUTO_R_ENABLE_OLLAMA_EMBEDDINGS` flag enables background preparation
for active research projects. A leased worker persists batches (default 8, optional
`CHUNK_EMBEDDING_BATCH_SIZE=1..32`), reuses completed vectors, retries failures and
rescans projects after thirty seconds. Profile changes select a new vector cache.
The current backend uses normalized cosine ranking over PostgreSQL array storage;
ANN/pgvector scaling and tuned multi-channel ranking are separate work.

Every query filters current document links, program ownership, lifecycle, extraction,
chunk set, explicit document selection and excluded chunk IDs. Input hashes match
current text, and model digest/lifecycle are checked again after query embedding.
Archived, unlinked and superseded source chunks cannot contribute vector results.
The Advanced page-level Dense and governed memory deployments retain their separate
profiles, evaluations and activation contracts.

`scripts/build-chunk-index.mjs PROJECT_ID` builds/resumes the configured local index.
`scripts/evaluate-chunk-retrieval.mjs PROJECT_ID` checks the development seeds and
actual chat dispatcher against local vectors, with remote answer generation disabled.
Before figure-label regrouping, the 26-paper project had 1,568 eligible vectors; 262 other chunks were excluded by
eligibility/source-role rules. Five development queries retained their known positive
quotes in Top-5. This does not constitute held-out accuracy or semantic entailment.

## Offline retrieval evaluation

Run `node --env-file-if-exists=.env scripts/evaluate-paper-retrieval.mjs PROJECT_ID`
to evaluate the current keyword/entity selectors on development seeds from the
existing paper library. An optional second positional argument supplies a JSON
suite with reviewed annotations. Reports are private generated artifacts under
`runtime/evaluations/`, not scientific records or imported literature.

Each case specifies a query, `pair` or `topic` mode, fixed English terms for topic
recall, a development/held-out split, review status and source-title/document,
exact-quote, page and relevance annotations. Complete reviewed judgments require
a reviewer, labels for every corpus document and the current corpus fingerprint.
The `paper-source-corpus-v2` fingerprint binds source text, page lists, segment
locations, table members/context, section and retrieval order using canonical
serialization. Derived judgments are excluded from this source identity. Changes
to quote-page mapping therefore invalidate the old frozen corpus even when text
and the overall page list are unchanged. Annotation validation, regression rebasing
and evidence scoring share the segment-aware quotation/page matcher. Older frozen
inputs remain historical; create a new explicitly development-used regression
instead of rewriting their hashes.
Without complete reviewed judgments on the bound corpus, full Recall@K and
Precision@K remain null; reports expose known-positive
recall, known-evidence recall, judged precision and unjudged counts. Missing or
changed references and false relation confirmations are explicit failures.

The same evaluator accepts another retrieval adapter for later Dense/fusion/
reranking comparison. Latency and estimated context tokens are recorded, with
zero model calls in the default offline runner. Fixed query terms exclude query
translation quality. Current real-corpus seeds are not a reviewed held-out set;
PPT acceptance material must not be used to tune this baseline.

### Annotation and frozen suites

These are internal developer/evaluator tools. Experimental researchers do not
need to annotate their paper library to use Auto R or unlock research features.
The product's Evaluations page instead runs automatic preparation/source-field
checks and known development regressions, with explicit coverage limits. Reference
curation may use trusted datasets and targeted internal review; it is not assigned
to every project user.

Generate a private standalone annotation page with
`node --env-file-if-exists=.env scripts/prepare-paper-evaluation.mjs PROJECT_ID review`.
It displays the existing corpus excerpts and local original-PDF links, preserves
browser drafts, validates source text/pages, and exports annotations. New query
families can be added separately; development-used seeds remain development cases.
An explicit per-case reviewer sign-off requires judgments for every document.

After review, run
`node --env-file-if-exists=.env scripts/prepare-paper-evaluation.mjs PROJECT_ID freeze REVIEWED_SUITE_JSON`.
This validates corpus fingerprint, document coverage, source quotes/pages and
review metadata without running retrieval, then writes a sealed JSON suite.
Pass that file to the evaluation runner. Exact duplicate questions and declared
query families cannot cross splits. A changed seal fails before evaluation.
The seal checks integrity, not reviewer identity or past data exposure. A complete
reviewed and sealed held-out set is required for held-out acceptance eligibility.
Adapters receive sanitized query-only cases, with no answer annotations or split
metadata; custom adapters have unknown model usage unless measured separately.
# Literal structure candidates

Knowledge cards retain `structureCandidates` with the local RDKit profile and
source-bound SMILES entries. Only explicit `SMILES:` text or cells below a
same-column `SMILES` header are considered. Valid syntax receives canonical SMILES
and a fingerprint; invalid/nonconcrete strings remain invalid. Every entry keeps
the original quote, chunk/set/extraction identity and physical pages. Repeated
table text retains cell identity rather than inventing an exact text offset.
Experimental roles, compound-to-experiment assignment and scientific correctness
remain unreviewed; this is not name-to-structure inference.

Caption-linked chemical figures and Schemes retain separate `recognition-required`
regions with asset hashes, page links and null SMILES. They cannot contribute
structure matches. The card preview exposes these pending regions without asking
experimental researchers to label the corpus. Query-time structure matching includes literal paper SMILES
alongside encoded formal reaction components and rechecks source versions before
publishing; it does not create formal Reaction/Evidence records.

Migration 155 adds local molecule-image transcription records. Current
caption-linked regions queue automatically when pinned local model assets are
prepared. MolDet detects individual molecule boxes, then MolParser-Mobile
transcribes each crop. Original bytes are hash-checked before and after inference;
current document/extraction/set/asset identity is checked before publication.
Tasks retain retry, lease, cancellation and stale-source states.

Completed recognition remains an unreviewed candidate set. RDKit checks plain
SMILES syntax; E-SMILES extensions, Markush wildcards, unknown tokens, invalid
strings and truncation cannot become definite structures. Original images and
candidate depictions are shown with numbered boxes. Detector confidence is not
recognition accuracy. These predictions do not enter confirmed structure recall,
graph facts, formal Evidence or Reaction records. Diagnostics report image
candidates needing verification. The real eight-region run produced 20 candidates:
14 parseable, five extended/Markush and one invalid; none is independently verified.

Migration 156 adds optional per-candidate correction/exclusion/restoration records.
Feedback binds the image task, candidate index, original prediction/image hash
and expected revision. Original model output remains immutable; corrections store
separate canonical SMILES and rationale. Corrections remain unverified and do not
confirm image identity, stereochemistry, roles or reaction pairing. Excluded
candidates leave active image-lead retrieval; restoration retains prior corrections.
New source/model versions do not silently inherit old feedback. These are targeted
user corrections, not a corpus-labelling requirement for researchers.

Structure queries can additionally return up to five tentative image leads from
at most 100 current parseable candidates. Their similarity/substructure result
applies to a predicted or corrected string, not a verified molecule in the paper.
Leads retain original image regions, page links and feedback-version hashes. They
have no S citation IDs and cannot serve as original quotations or evidence in
formal hypothesis/action promotion. A changed or excluded lead invalidates
publication and cached retries; historical replies keep their original snapshots.
