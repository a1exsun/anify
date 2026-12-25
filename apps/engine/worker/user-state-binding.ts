import { RpcTarget, WorkerEntrypoint } from 'cloudflare:workers';
import type { UserStateDO } from './user-state-do.ts';

// Keep DO calls inside the remote invocation: forwarding a raw DO stub through
// Wrangler's remote tunnel can leave the invocation without pending I/O.
class UserStateTarget extends RpcTarget {
  #stub: DurableObjectStub<UserStateDO>;

  constructor(stub: DurableObjectStub<UserStateDO>) {
    super();
    this.#stub = stub;
  }

  async getSnapshotJson(): Promise<string> {
    return await this.#stub.getSnapshotJson();
  }

  async getReceiptJson(operationId: string, stage: string): Promise<string | null> {
    return await this.#stub.getReceiptJson(operationId, stage);
  }

  async getCharacterMemories(character: string): Promise<string> {
    return await this.#stub.getCharacterMemories(character);
  }

  async isBoundElsewhere(bindingsJson: string): Promise<boolean> {
    return await this.#stub.isBoundElsewhere(bindingsJson);
  }

  async getCompanionsJson(): Promise<string> {
    return await this.#stub.getCompanionsJson();
  }

  async getMediaBookmarksJson(): Promise<string> {
    return await this.#stub.getMediaBookmarksJson();
  }

  async getSlotJson(slotJson: string): Promise<string | null> {
    return await this.#stub.getSlotJson(slotJson);
  }

  async clearUserData(): Promise<void> {
    await this.#stub.clearUserData();
  }

  async commitStageJson(inputJson: string): Promise<string> {
    return await this.#stub.commitStageJson(inputJson);
  }
}

export class UserStateBinding extends WorkerEntrypoint<Cloudflare.PreviewEnv> {
  getByName(uid: string): UserStateTarget {
    return new UserStateTarget(this.env.USER_STATE.getByName(uid));
  }
}
