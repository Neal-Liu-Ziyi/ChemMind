import {scanForSensitiveData} from '@auto-r/agent';
import {experimentHash} from './workspace-experiment-policy.mjs';
import {validateMeasurementResult as validateMeasurements} from '@auto-r/contracts/measurement';
export {assessMeasurementResult} from '@auto-r/contracts/measurement';
export function validateMeasurementResult(input,protocol){if(!scanForSensitiveData(input||{}).safe)throw new Error('Remove credentials from measurement records');return validateMeasurements(input,protocol);}
export function measurementContextHash(experiment,hypotheses,version){return experimentHash({experimentId:experiment.id,status:experiment.status,protocol:experiment.protocol,hypotheses:hypotheses.map(h=>({id:h.id,version:h.current_version,status:h.status})),version});}
