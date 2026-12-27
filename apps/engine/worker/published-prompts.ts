import { WorkerEntrypoint } from 'cloudflare:workers';
import { publishedPromptsResponse } from './prompt-runtime.ts';

// This entrypoint is reachable only through an explicit service binding, which Shell has. It asks for no sign-in.
export class PublishedPrompts extends WorkerEntrypoint<Env> {
  fetch(request: Request): Promise<Response> {
    return publishedPromptsResponse(request, this.env);
  }
}
