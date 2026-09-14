declare module '@auto-r/contracts/measurement' {
 export function validateMeasurementResult(input: unknown, protocol: unknown): import('./MeasurementResultPanel').MeasurementInput;
 export function assessMeasurementResult(input: import('./MeasurementResultPanel').MeasurementInput, protocol: unknown): {summary:string;primaryOutcome:string};
}
