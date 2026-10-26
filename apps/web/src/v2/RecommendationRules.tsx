import {useTranslation} from './localization';
import {dimensionNames} from './recommendation-api';

export interface ScoreRubric {key:string;criteria?:Array<{key:string;label:string;max:number;anchors:Array<{score:number;description:string}>}>}
export function RecommendationRules({rubric}:{rubric:ScoreRubric[]}){
 const {t}=useTranslation();
 return <details><summary>{t('Scoring rules and interpretation','评分规则与解释')}</summary>
 <p>{t('The first five dimensions each sum four continuous 0–25 criteria. Anchors guide interpretation; intermediate values are allowed. The overall score is the arithmetic mean of all six dimensions, including cost.','前五个维度各由四个连续 0–25 分子项相加；锚点是判断参照，可取中间分值。总分为包含成本在内的六项算术平均。')}</p>
 <p>{t('Missing criteria retain bounds, not zero. Scores and evidence confidence are distinct. Hard conflicts cannot be offset by a high average.','缺项保留区间，不记零；分数与证据充分程度分开。高平均分不能抵消硬性冲突。')}</p>
 <p>{t('A hollow chart point is the sum of assessed criteria, not an imputed full score. Adjacent available points use solid connectors in the same substrate color. Hover or expand score details for bounds from the known subtotal to that subtotal plus the maximum missing contribution. No point is drawn when all criteria are unknown and lines do not bridge that axis. These are missing-data bounds, not statistical confidence intervals; ranking and saved totals remain unchanged.','图中空心点是已评子项合计，不是补齐缺项后的完整得分。相邻有效指标点统一使用同底物颜色的实线连接。悬浮提示及评分详情保留从已知合计至“合计＋缺项最高可能贡献”的区间；全部子项未知时不画点，也不跨过该轴连线。这是缺失信息的上下界，不是统计置信区间，不改变保存的总分或排序。')}</p>
 {rubric.filter(d=>d.criteria?.length).map(d=><details key={d.key}><summary>{t(...dimensionNames[d.key])}</summary>{d.criteria!.map(c=><div key={c.key}><strong>{c.label} · 0–{c.max}</strong><ul>{c.anchors.map(a=><li key={a.score}>{a.score}：{a.description}</li>)}</ul></div>)}</details>)}
 <p>{t('Cost = 100 / (1 + substrate price per mmol / frozen comparison median). Only distinct substrates in the same background, currency and package class form the benchmark. Reference standards are excluded.','成本分 = 100 ÷（1＋底物摩尔单价 ÷ 本轮基准中位价）。基准仅包含同背景、同币种、同包装类别的不同底物，排除分析标准品，并随版本保存。')}</p>
 <p>{t('Molar prices use nominal amount without purity adjustment. Prefer laboratory packages; packages ≥1 kg or ≥5 L are grouped separately. They are not experiment costs or procurement budgets.','摩尔单价按名义物质的量计算，不作纯度折算。优先常规实验室包装；≥1 kg 或 ≥5 L 的大包装单列。单价不等于实验费用或采购预算。')}</p>
 </details>;
}
