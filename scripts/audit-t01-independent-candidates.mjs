import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getProjectKnowledgeCards } from '../apps/api/src/repositories/literature-card-repository.mjs';
import { closeDatabase } from '../apps/api/src/repositories/database.mjs';
import { knownEntities, localEntityPlan, normalizeEntityPlan } from '../apps/api/src/services/chemical-entity-policy.mjs';
import { explicitReactionMatch, selectReactionEvidence } from '../apps/api/src/services/reaction-pair-policy.mjs';
import { selectCardEvidence } from '../apps/api/src/services/paper-query-policy.mjs';

const projectId = process.argv[2];
if (!projectId) throw new Error('Usage: node scripts/audit-t01-independent-candidates.mjs PROJECT_ID');

const cases = [
  { id: 'HOLDOUT-PAIR-01', question: 'Which papers study acetic acid and ethanol in the same esterification experiment?', mode: 'pair' },
  { id: 'HOLDOUT-PAIR-02', question: 'Which papers study levulinic acid and ethanol as the reaction pair?', mode: 'pair' },
  { id: 'HOLDOUT-PAIR-03', question: 'Which papers study oleic acid and methanol in the same experiment?', mode: 'pair' },
  { id: 'HOLDOUT-PAIR-04', question: 'Which papers study decanoic acid and ethanol with a heterogeneous solid catalyst?', mode: 'pair' },
  { id: 'HOLDOUT-PAIR-05', question: 'Which papers study propanoic acid and ethanol esterification?', mode: 'pair' },
  { id: 'HOLDOUT-PAIR-06', question: 'Which papers study benzoic acid and benzyl alcohol under microwave irradiation?', mode: 'pair' },
  { id: 'HOLDOUT-TOPIC-01', question: 'Which papers report catalyst reuse across multiple esterification cycles?', mode: 'topic', terms: ['catalyst reuse', 'reusable', 'recycle', 'cycles'] },
  { id: 'HOLDOUT-TOPIC-02', question: 'Which papers report external calibration for quantitative analysis?', mode: 'topic', terms: ['external calibration'] },
  { id: 'HOLDOUT-TOPIC-03', question: 'Which papers compare conversion with isolated yield or product recovery?', mode: 'topic', terms: ['conversion', 'isolated yield', 'recovery'] },
  { id: 'HOLDOUT-TOPIC-04', question: 'Which papers report a reaction kinetic model for esterification?', mode: 'topic', terms: ['reaction kinetic model', 'kinetics', 'esterification'] },
];

const clean = value => String(value || '').replace(/[\r\n]+/g, ' ').trim();
const firstText = source => {
  const units = source.evidenceUnits || [source];
  return units.find(unit => unit.fullText || unit.text)?.fullText || units.find(unit => unit.text)?.text || '';
};

try {
  const library = await getProjectKnowledgeCards(projectId);
  const reports = [];
  for (const item of cases) {
    if (item.mode === 'pair') {
      const plan = localEntityPlan(item.question) || normalizeEntityPlan({ entities: knownEntities(item.question) }, item.question);
      if (!plan?.valid) {
        reports.push({ ...item, status: 'needs-review', reason: 'local-entity-plan-unavailable', candidates: [] });
        continue;
      }
      const selection = selectReactionEvidence(library.cards, plan);
      reports.push({
        ...item,
        entities: plan.entities.map(entity => ({ id: entity.id, name: entity.name, role: entity.role })),
        candidateCount: selection.candidates,
        candidates: selection.sources.slice(0, 12).map(source => {
          const direct = explicitReactionMatch(source, plan);
          return {
            documentId: source.documentId,
            title: source.title,
            status: direct?.status || 'needs-review',
            pages: [...new Set((source.evidenceUnits || []).flatMap(unit => unit.pages || []))],
            excerpt: clean(firstText(source)).slice(0, 1200),
          };
        }),
      });
    } else {
      const selection = selectCardEvidence(library.cards, item.terms, 'topic');
      reports.push({
        ...item,
        candidateCount: selection.candidates,
        candidates: selection.sources.slice(0, 12).map(source => ({
          documentId: source.documentId,
          title: source.title,
          status: 'needs-review',
          pages: source.pages || [],
          excerpt: clean(source.text).slice(0, 1200),
        })),
      });
    }
  }
  const createdAt = new Date().toISOString();
  const report = { version: 't01-independent-machine-review-v1', projectId, createdAt, corpusDocuments: library.cards.length, reports, limitations: [
    'This is a machine-generated candidate review, not an independent scientific sign-off.',
    'Entity co-occurrence does not establish a same-experiment reaction.',
    'Titles, abstracts, references, reagent lists and cited work remain candidates until source scope is checked.',
  ] };
  const directory = path.resolve('runtime/evaluations');
  await mkdir(directory, { recursive: true });
  const stamp = Date.now();
  const jsonFile = path.join(directory, `t01-independent-machine-review-${stamp}.json`);
  const mdFile = path.join(directory, `t01-independent-machine-review-${stamp}.md`);
  await writeFile(jsonFile, JSON.stringify(report, null, 2));
  const lines = [`# T01 独立问题机器核查`, ``, `项目：${projectId}`, `论文数：${library.cards.length}`, `生成时间：${createdAt}`, ``];
  for (const result of reports) {
    lines.push(`## ${result.id}`, ``, `问题：${result.question}`, ``);
    if (result.entities) lines.push(`实体：${result.entities.map(entity => `${entity.name}（${entity.role}）`).join('；')}`, ``);
    lines.push(`候选数：${result.candidateCount ?? 0}`, ``);
    for (const candidate of result.candidates || []) lines.push(`- **${candidate.title}** · ${candidate.status} · p.${candidate.pages.join(', ') || '?'}`, `  ${candidate.excerpt}`, ``);
  }
  lines.push('## 使用边界', '', ...report.limitations.map(item => `- ${item}`), '');
  await writeFile(mdFile, lines.join('\n'));
  console.log(JSON.stringify({ jsonFile, mdFile, cases: reports.length, documents: library.cards.length, candidateCounts: reports.map(item => ({ id: item.id, candidates: item.candidateCount ?? 0 })) }));
} finally {
  await closeDatabase();
}
