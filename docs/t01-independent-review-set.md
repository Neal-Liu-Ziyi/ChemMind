# T01 独立留出集：首批研究人员审核清单

这份清单用于 T01 的独立检索评测。题目没有用于现有开发评测，审核完成后才可以冻结为 held-out 集。

审核时只需要确认三件事：

1. 候选论文是否真正研究了问题中的反应或主题；
2. 原句是否描述本文自己的实验，而不是引用他人工作、背景介绍或仅仅共现；
3. 原句对应的物理页码是否正确。

没有足够证据时请选择“尚待核查”，不要根据标题或关键词直接判定为正例。

| ID | 问题 | 类型 | 当前自动候选 | 需要确认的边界 |
| --- | --- | --- | --- | --- |
| HOLDOUT-PAIR-01 | Which papers study acetic acid and ethanol in the same esterification experiment? | 反应配对 | Inorganic solid supported polymer acid catalyst；Carbon as a catalyst: Esterification of acetic acid with ethanol；Esterification of aqueous lactic acid solutions with ethanol | 区分乙酸为底物与乙醇仅作溶剂/洗涤剂 |
| HOLDOUT-PAIR-02 | Which papers study levulinic acid and ethanol as the reaction pair? | 反应配对 | Levulinic acid esterification with ethanol to ethyl levulinate production；Esterification of levulinic acid with ethanol catalyzed by sulfonated carbon catalysts；Esterification of levulinic acid with ethanol over sulfated Si-doped ZrO2 | 区分本文实验与综述或背景引用 |
| HOLDOUT-PAIR-03 | Which papers study oleic acid and methanol in the same experiment? | 反应配对 | Simultaneously carbonized and sulfonated sugarcane bagasse；Sulfonated Carbon Aerogel as Strong Solid Acid Catalyst；Sulfonated Carbon Material as An Efficient Solid Acid Catalyst | 确认酸和醇都属于同一实验，而不是只在摘要或引言中共现 |
| HOLDOUT-PAIR-04 | Which papers study decanoic acid and ethanol with a heterogeneous solid catalyst? | 反应配对 | Reaction kinetic models for heterogeneous solid catalyzed esterification of decanoic acid with ethanol | 核对反应对象、催化剂和物理页码 |
| HOLDOUT-PAIR-05 | Which papers study propanoic acid and ethanol esterification? | 反应配对 | Investigation of sulfonated solid acid catalysts derived from oil palm kernel shell, corncob, and diatomaceous earth | 确认 propanoic acid/ethanol 是本文实验底物，而非产品背景 |
| HOLDOUT-PAIR-06 | Which papers study benzoic acid and benzyl alcohol under microwave irradiation? | 反应配对 | Benzyl benzoate and dibenzyl ether from benzoic acid and benzyl alcohol under microwave irradiation | 确认目标产物和副产物是否都属于同一实验 |
| HOLDOUT-TOPIC-01 | Which papers report catalyst reuse across multiple esterification cycles? | 主题查询 | Reaction kinetic models for heterogeneous solid catalyzed esterification of decanoic acid with ethanol；Sulfonated Sargassum horneri carbon；其他含 reuse/recycle 的论文 | 区分实际重复实验与一般性“可回收”描述 |
| HOLDOUT-TOPIC-02 | Which papers report external calibration for quantitative analysis? | 主题查询 | Sulfonated carbon aerogel derived from coir fiber as high performance solid acid catalyst for esterification | 确认原句包含实际定量方法，而非 calibration 关键词共现 |
| HOLDOUT-TOPIC-03 | Which papers compare conversion with isolated yield or product recovery? | 主题查询 | 由研究人员根据正文候选补充 | 必须保留 measurement basis，不能把 conversion 当成 isolated yield |
| HOLDOUT-TOPIC-04 | Which papers report a reaction kinetic model for esterification? | 主题查询 | Reaction kinetic models for heterogeneous solid catalyzed esterification of decanoic acid with ethanol；Kinetics of the esterification of benzoic acid with n-octyl alcohol or isooctyl alcohol | 确认正文确实给出动力学模型，而非仅提到 kinetics |

## 审核记录格式

每个问题至少保留一条明确的相关候选和一条明确的反例或“尚待核查”候选。对相关候选填写：

- 论文标题或 `documentId`；
- 物理页码；
- 支持判断的原句；
- `relevant`、`irrelevant` 或 `needs-review`；
- 若是反应配对，确认酸、醇是否在同一个实验或底物条目中。

审核完成后，再将结果录入 `paper-evaluation-review`，冻结为 `evaluation-only`。在冻结前不得用这批题目调召回词、融合权重或重排序参数。
