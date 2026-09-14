# OCSR 替代模型兼容性预检

核对日期：2026-09-14。目标是在保留共享 Python/OCR 环境的前提下，为当前识别失败寻找可验证的对照，不根据模型名称推断准确率。

## 结果

MolScribe 的开发识别链路已接通，但现有对照不支持替换生产模型。未降级已有依赖；经预检仅新增 RDKit 2025.3.6，并复测了原 OCR 和 Worker。固定权重、词表、序列解码和图重建现已完成下述检查。

官方 `setup.py` 声明的 MolScribe 版本为 1.1.1。与本机共享环境的比较：

| 项目 | 官方安装约束 | 本机核对结果 |
| --- | --- | --- |
| NumPy | >=1.19.5, <2.0 | 2.3.5，不满足约束 |
| timm | 0.4.12 | 1.0.26，不满足约束 |
| albumentations | 1.1.0 | 未安装 |
| OpenNMT-py | 2.2.0 | 未安装 |
| SmilesPE | 0.0.3 | 未安装 |

依据：[官方安装配置](https://raw.githubusercontent.com/thomas0809/MolScribe/main/setup.py)。本机另有 Torch 2.14.0、torchvision 0.29.0、Transformers 4.57.6。OpenCV 安装元数据同时列有 opencv-python 5.0.0.93 和 opencv-contrib-python 4.10.0.84，实际导入 `cv2.__version__` 为 4.10.0；不能把包元数据当成实际运行版本。此次没有更改这些安装。

实际 API 探针使用现有 timm，以 `pretrained=False` 构造 `swin_base_patch4_window12_384`：构造成功，但模型没有 `absolute_pos_embed` 和 `pos_drop` 属性。这个结论仅适用于名称含 `patch` 的内置 timm 分支；完整源码显示 MolScribe 另有自带的 `swin_base` 实现，不能据此认定默认网络整体无法适配。[固定版本编码器代码](https://github.com/thomas0809/MolScribe/blob/7296a30413eb55436702011efdff78131f66d162/molscribe/model.py)

## 编码器适配进展

官方源码已固定到 `7296a30413eb55436702011efdff78131f66d162`，保存在 `runtime/vendor/MolScribe-7296a304`，许可证保留。`node scripts/prepare-molscribe-source.mjs` 可准备并检查同一版本；发现已有内容变化时拒绝覆盖。

开发兼容层 `services/document-parser/molscribe_swin_compat.py` 验证上游 Swin 文件 SHA-256，再适配已移除的 timm 导入、构造元数据及默认初始化接口。上游前向张量计算保留；不下载预训练权重，也不更改 timm 注册表。

共享环境运行 `python -I -B scripts/check-molscribe-encoder.py` 已通过：384×384 输入得到 `[1,144,1024]` 特征，四级隐藏状态为 `[1,9216,128]`、`[1,2304,256]`、`[1,576,512]`、`[1,144,1024]`，均为有效数值。参数量 86,878,584。隐藏状态沿用上游的 B,L,C 格式，不替换成另一分支的 B,H,W,C 格式。

编码器的独立前向检查最初未加载权重；后续严格权重验证见下节。接口可运行仍不等于分子识别正确。

## 推理预处理适配

`services/document-parser/molscribe_preprocess.py` 已复现推理所需的 uint8 RGB 流程：精确裁去纯白边缘、四边补 5 像素、双线性缩放、RGB 灰度化、float32 归一化、C,H,W 张量。训练增强、非空关键点和不支持的图像类型会拒绝。

对照使用 MolScribe 固定源码中的 CropWhite 方法，以及 Albumentations 1.1.0 固定提交 `dd0c5dbf1b28d7e78f1fbd93139089e04144cfd3` 的灰度和归一化函数；仅提取并执行这些已校验函数，没有安装旧版库。准备命令为 `node scripts/prepare-molscribe-source.mjs --with-preprocessing-reference`。

共享环境执行 `python -I -B scripts/check-molscribe-preprocess.py`，48 张冻结结构图像与 7 个白边、近白像素、边缘及随机颜色样本，共 55 个张量逐值一致，输入图像未被修改。该比较使用当前实际加载的 OpenCV 4.10.0，不声称跨所有历史 OpenCV 二进制实现均一致。`check-molscribe-encoder.py` 也已验证图像经过预处理后进入编码器，输出尺寸正确且数值有效。

词表、结构重建和完整图像对照进展见下节。

## 解码核心与权重验证

OpenNMT 2.2.0 源码固定到 `9f5abd1cea8915f4d6cc74d8a68791acd6f5acc1`。`molscribe_decoder_compat.py` 只加载经 SHA-256 校验的推理定义，保留上游函数体；没有安装 OpenNMT，也没有向 `sys.modules` 假装注册整个框架。

`check-molscribe-decoder.py` 验证六层、256 维解码器的整段与逐步计算、来源掩码及缓存重排。最大缓存计算误差为 7.15×10⁻⁷，在 10⁻⁵ 容差内。该测试针对底层解码核心，不证明词表、完整搜索策略或图像识别正确。

官方权重仓库固定到 `a0189776b7415b82795c7ee81eed311bf5c8724b`。文件 `swin_base_char_aux_1m680k.pth` 大小为 1,134,173,494 字节，SHA-256 为 `32821fa4ba8d17f9a92e374601438c5e757947dbf1141e9ad0ef51cccfa1c501`，与固定仓库的 LFS 指针一致。文件存放在 `runtime/models/MolScribe-a0189776/`，不在 Python 环境中。

`check-molscribe-checkpoint.py` 使用 `weights_only=True`、CPU 和内存映射读取权重，不回退到不受限 pickle 加载。编码器 351 个键、解码器 168 个键在去除已知前缀后，名称集合、形状、类型全部匹配，并执行 `strict=True` 加载。已加载模型的首个解码步骤产生有效 `[1,1,229]` 输出；检查现已绑定真实词表，完整识别比较见下节。

复现准备：`node scripts/prepare-molscribe-source.mjs --with-decoder-reference`，然后 `node scripts/prepare-molscribe-weights.mjs`；检查脚本均使用共享 Python 3.11 解释器运行。

## 词表、图重建与识别对照

SmilesPE 原子级 tokenizer 源码固定到 `e5f27dfea0778966818ac0a9dd23ac646c62707d`，以 `--with-tokenizer-reference` 准备源码，不安装该包。真实词表为 101 个字符/特殊项与两组 64 个坐标项，共 229 项。18 个结构的往返转换、原子索引和坐标量化检查通过；9 类缺失、越界、未结束等序列被拒绝。

`molscribe_neural_compat.py` 使用固定权重完成贪心序列解码和成键预测；`molscribe_graph_compat.py` 复用固定上游图重建与手性处理，开启失败传播并拒绝未解析基团。没有用参考标签修补预测，也没有丢弃盐的次要离子。Python RDKit 新增前的依赖解析确认不改变已有 NumPy/Pillow；安装后真实 OCR 回归及 7 项 Worker 契约/传输测试通过。

`evaluate-molscribe-quality.mjs` 对同一冻结输入评估，保留原始图、molfile、每批预测、后端信息和错误：

| 输入 | 当前模型 | MolScribe | MolScribe 相对变化 |
| --- | --- | --- | --- |
| 48 张合成图像 | 40/48 | 42/48 | 改善 4 个，退化 2 个 |
| 64 张公开图像 | 55/64 | 54/64 | 改善 1 个，退化 2 个 |

结果分别位于 `runtime/evaluations/molscribe-quality-DkumxN` 与 `runtime/evaluations/molscribe-quality-EKSN3h`。公开集旋转一致性筛查接受 61 个，其中 53 个与标签一致、8 个不符，说明一致性不能独立认证身份。生产模型和当前公开基准报告选择没有改变。该适配仍是开发工具，没有接入生产检测、任务门控或模型选择。

官方接口使用 `torch.load`，并用 `strict=False` 加载状态字典；适配时必须单独核对权重来源、加载方式与缺失/多余键，不能把“没有抛出加载异常”视为正确复现。[官方推理接口](https://raw.githubusercontent.com/thomas0809/MolScribe/main/molscribe/interface.py)

## 后续适配验收

1. 上游代码、权重、词表和图重建已固定并核对；保留当前完整对照及退化案例。
2. 保持现有共享环境，检查编码器张量布局、权重键及解码依赖，复现官方预处理与图转分子逻辑。
3. 对相同的完整冻结结构集进行识别，保留同位素、电荷、盐组分和立体化学的严格比较；不从参考标签修补预测。
4. 再用公开图像样本和当前论文图像检查是否泛化，并复跑现有 OCR/Worker 流程。只有证据支持时才考虑生产切换。

官方 MolParser 集合目前展示 Mobile 模型，以及名称相近的语料数据集；本次未找到已核对、可直接替换的更大 MolParser 权重。[官方集合](https://huggingface.co/collections/UniParser/molparser)

这份预检不证明 MolScribe 优于当前模型，也不关闭 V3 的独立结构识别质量验收。
