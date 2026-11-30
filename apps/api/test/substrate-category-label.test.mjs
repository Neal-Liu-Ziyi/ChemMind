import test from 'node:test';
import assert from 'node:assert/strict';
import {substrateCategoryLabel,substrateDiagnosticLabel} from '../../web/src/v2/substrate-category-label.ts';
import {substrateDiagnosticText} from '../src/services/substrate-exploration-policy.mjs';

test('English UI uses the English label from existing Chinese exploration records',()=>{
  const category={id:'acids',name:'羧酸',english:'carboxylic acids'};
  assert.equal(substrateCategoryLabel(category,'en'),'carboxylic acids');
  assert.equal(substrateCategoryLabel(category,'zh'),'羧酸');
  assert.equal(category.name,'羧酸');
});
test('switching to Chinese also handles newly generated English category names',()=>{
  assert.equal(substrateCategoryLabel({id:'alcohols',name:'alcohols and phenols',english:'alcohols and phenols'},'zh'),'醇与酚');
});
test('custom category labels retain supplied translations and tolerate incomplete old records',()=>{
  assert.equal(substrateCategoryLabel({id:'custom',name:'自定义底物',english:'custom partners'},'en'),'custom partners');
  assert.equal(substrateCategoryLabel({id:'custom',name:'Custom partners',english:''},'en'),'Custom partners');
  assert.equal(substrateCategoryLabel(undefined,'en'),'');
});

test('custom labels and free-form diagnostics cannot resolve inherited object properties',()=>{
  for(const id of ['constructor','toString','__proto__']){
    assert.equal(substrateCategoryLabel({id,name:'Custom partners'},'zh'),'Custom partners');
    assert.equal(substrateDiagnosticLabel(id,'en'),id);
  }
});

test('legacy system diagnostics render consistently with English exports without changing saved values',()=>{
  const saved={gaps:['具体有效候选 0/5；数量目标不是凑数配额','已隔离偏离范围或结构类别不符的候选'],exclusionReasons:['与固定组分或目标的适用关系待核实'],disposition:'excluded'};
  const before=structuredClone(saved);
  const texts=[...saved.gaps,...saved.exclusionReasons,
    '名称与本地已知化合物结构不一致','结构缺失、含通配符或无法解析','与本轮目标不符','结构未通过本类别规则检查',
    '骨架或指纹覆盖集中，需要优先查找不同核心结构','部分候选缺少可解析的具体结构','部分候选只有假设，缺少可核对的原文依据',
    '存在反对证据，需要人工审阅适用边界','项目原文检索失败','在线文献检索失败','含已排除元素 Cl','工具未完成：项目原文检索失败'];
  for(const text of texts){
    const translated=substrateDiagnosticLabel(text,'en');
    assert.equal(translated,substrateDiagnosticText(text,'en'));
    assert.doesNotMatch(translated,/\p{Script=Han}/u);
    assert.equal(substrateDiagnosticLabel(text,'zh'),text);
  }
  assert.equal(substrateDiagnosticLabel(saved.gaps[0],'en'),'Eligible concrete candidates: 0/5; the target is not a quota');
  assert.match(substrateDiagnosticLabel(saved.exclusionReasons[0],'en'),/remains unverified$/);
  assert.deepEqual(saved,before);
});

test('diagnostic display preserves free-form scientific statements and literal quotes',()=>{
  for(const text of ['研究者认为该反应需要进一步验证','“与本轮目标不符” is a literal quotation.','An untested hypothesis.']){
    assert.equal(substrateDiagnosticLabel(text,'en'),text);
  }
  assert.equal(substrateDiagnosticLabel(undefined,'en'),'');
});
