import {loadLiteratureNetworkCorpus} from '../repositories/literature-network-repository.mjs';
import {buildLiteratureNetwork,networkCsv} from './literature-network.mjs';
import {renderLiteratureNetworkSvg} from './literature-network-svg.mjs';

export async function generateLiteratureNetwork(projectId,options={}) {
  const {project,documents}=await loadLiteratureNetworkCorpus(projectId,options);
  const graph={...buildLiteratureNetwork(documents,options),projectId:project.id,projectName:project.name,generatedAt:new Date().toISOString()};
  return {graph,svg:renderLiteratureNetworkSvg(graph),nodesCsv:networkCsv(graph,'nodes'),edgesCsv:networkCsv(graph,'edges')};
}
