// Result feedback can revise support/status without redefining the hypothesis.
// Derive the last definition revision from the immutable version history.
export async function bindHypothesisDefinitionVersions(client,projectId,hypotheses=[]){
 const result=[];
 for(const h of hypotheses){
  const version=Number(h.version??h.current_version);
  const row=Number.isInteger(version)&&version>0?(await client.query("SELECT MAX(version)::int AS version FROM hypothesis_versions WHERE project_id=$1 AND hypothesis_id=$2 AND version<=$3 AND change_source<>'measurement-result-review'",[projectId,h.id,version])).rows[0]:null;
  result.push({...h,definitionVersion:row?.version||0});
 }
 return result;
}
