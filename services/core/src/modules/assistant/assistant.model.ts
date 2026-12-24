export interface AssistantModelRequest {
  instructions: string;
  input: string;
  schema: Record<string, unknown>;
}

export interface AssistantModel {
  generateJson(request: AssistantModelRequest): Promise<unknown>;
}

export class AssistantModelError extends Error {
  constructor(readonly reason: string) {
    super(`Assistant model failed: ${reason}`);
    this.name = 'AssistantModelError';
  }
}
