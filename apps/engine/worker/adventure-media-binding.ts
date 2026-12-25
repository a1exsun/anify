import { RpcTarget, WorkerEntrypoint } from 'cloudflare:workers';
import type { AdventureMedia } from './adventure-media-do.ts';
import type { MediaInput, MediaKind } from './media-model.ts';

// Await DO calls inside the remote invocation, as with UserStateBinding.
class AdventureMediaTarget extends RpcTarget {
  #stub: DurableObjectStub<AdventureMedia>;

  constructor(stub: DurableObjectStub<AdventureMedia>) {
    super();
    this.#stub = stub;
  }

  async enqueue(kind: MediaKind, input: MediaInput) {
    return await this.#stub.enqueue(kind, input);
  }

  async get(id: string) {
    return await this.#stub.get(id);
  }

  async getMany(ids: string[]) {
    return await this.#stub.getMany(ids);
  }

  async recent(sessionId: string, limit: number) {
    return await this.#stub.recent(sessionId, limit);
  }

  async illustration(sessionId: string, operationId: string) {
    return await this.#stub.illustration(sessionId, operationId);
  }
}

export class AdventureMediaBinding extends WorkerEntrypoint<Cloudflare.PreviewEnv> {
  getByName(uid: string): AdventureMediaTarget {
    return new AdventureMediaTarget(this.env.ADVENTURE_MEDIA.getByName(uid));
  }
}
