import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceReviewRelationsComplete} from '../src/repositories/experiment-source-review-repository.mjs';
test('supplemental review requires every relationship to be available and displayed',()=>{
 const complete={evidenceRelations:[{linkId:'L1'}],evidenceRelationCounts:{supporting:1,opposing:0,context:0},unavailableEvidenceRelations:0,omittedEvidenceRelations:0};
 assert.equal(sourceReviewRelationsComplete([complete]),true);
 assert.equal(sourceReviewRelationsComplete([{...complete,unavailableEvidenceRelations:1}]),false);
 assert.equal(sourceReviewRelationsComplete([{...complete,omittedEvidenceRelations:1}]),false);
 assert.equal(sourceReviewRelationsComplete([{...complete,evidenceRelationCounts:{supporting:2}}]),false);
});
