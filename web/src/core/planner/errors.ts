export type PlanErrorCode =
  | 'INVALID_PLAN'
  | 'ILLEGAL_DRAFT'
  | 'SERIES_COMPLETE'
  | 'BRANCH_EXISTS'
  | 'NODE_NOT_FOUND'
  | 'INVALID_OPERATION'
  | 'STORAGE_ERROR';

export class PlanError extends Error {
  readonly code: PlanErrorCode;

  constructor(code: PlanErrorCode, message: string) {
    super(message);
    this.name = 'PlanError';
    this.code = code;
  }
}
