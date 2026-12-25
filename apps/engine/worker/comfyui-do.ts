import { DurableObject } from 'cloudflare:workers';

import {
  COMFYUI_SD15_T2I_WORKFLOW_ID,
  buildWan22I2VWorkflow,
  buildWan22T2VWorkflow,
  buildSD15T2IWorkflow,
  parseComfyUIWan22I2VQueuedTask,
  parseComfyUIWan22T2VQueuedTask,
  parseComfyUISD15T2IQueuedTask,
  type ComfyUIWan22I2VQueuedTask,
  type ComfyUIWan22T2VQueuedTask,
  type ComfyUISD15T2IQueuedTask,
} from './comfyui-task.ts';
import {
  buildComfyUIViewUrl,
  getComfyUIHistory,
  getFirstOutputFilename,
  submitToComfyUI,
} from './lib/comfyui-client.ts';

type ComfyUITaskRow = {
  task_id: string;
  workflow_id: string;
  source: string;
  status: string;
  summary: string;
  input_json: string;
  prompt_id: string | null;
  r2_key: string | null;
  error_message: string | null;
  submit_error: string | null;
  submit_error_count: number;
  created_at: string;
  updated_at: string;
};

type ComfyUITaskStatus = 'queued' | 'running' | 'complete' | 'error';

type ComfyUIWan22I2VTaskStatus = Omit<ComfyUIWan22I2VQueuedTask, 'status'> & {
  status: ComfyUITaskStatus;
  promptId: string | null;
  r2Key: string | null;
  errorMessage: string | null;
};

type ComfyUIWan22T2VTaskStatus = Omit<ComfyUIWan22T2VQueuedTask, 'status'> & {
  status: ComfyUITaskStatus;
  promptId: string | null;
  r2Key: string | null;
  errorMessage: string | null;
};

type ComfyUISD15T2ITaskStatus = Omit<ComfyUISD15T2IQueuedTask, 'status'> & {
  status: ComfyUITaskStatus;
  promptId: string | null;
  r2Key: string | null;
  errorMessage: string | null;
};

type ComfyUITaskStatusResponse =
  | (ComfyUIWan22I2VTaskStatus & { workflowId: 'wan22_i2v' })
  | (ComfyUIWan22T2VTaskStatus & { workflowId: 'wan22_t2v' })
  | (ComfyUISD15T2ITaskStatus & { workflowId: 'sd15_t2i' });

const COMFYUI_TASK_TABLE = 'comfyui_tasks_v2';
const COMFYUI_POLL_ALARM_MS = 10_000;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

function parseQueuedTaskState(task: ComfyUIWan22I2VQueuedTask | ComfyUIWan22T2VQueuedTask | ComfyUISD15T2IQueuedTask): Record<string, unknown> {
  return task as unknown as Record<string, unknown>;
}

export class ComfyUI extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ensureTaskTable();
  }

  private ensureTaskTable(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS ${COMFYUI_TASK_TABLE} (
        task_id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'complete', 'error')),
        summary TEXT NOT NULL,
        input_json TEXT NOT NULL,
        prompt_id TEXT,
        r2_key TEXT,
        error_message TEXT,
        submit_error TEXT,
        submit_error_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private readTaskRow(taskId: string): ComfyUITaskRow | null {
    const rows = this.ctx.storage.sql.exec<ComfyUITaskRow>(
      `SELECT
         task_id,
         workflow_id,
         source,
         status,
         summary,
         input_json,
         prompt_id,
         r2_key,
         error_message,
         submit_error,
         submit_error_count,
         created_at,
         updated_at
       FROM ${COMFYUI_TASK_TABLE}
       WHERE task_id = ?
       LIMIT 1;`,
      taskId,
    ).toArray();
    return rows[0] ?? null;
  }

  private readTaskRows(): ComfyUITaskRow[] {
    return this.ctx.storage.sql.exec<ComfyUITaskRow>(
      `SELECT
         task_id,
         workflow_id,
         source,
         status,
         summary,
         input_json,
         prompt_id,
         r2_key,
         error_message,
         submit_error,
         submit_error_count,
         created_at,
         updated_at
       FROM ${COMFYUI_TASK_TABLE}
       ORDER BY created_at DESC, task_id DESC;`,
    ).toArray();
  }

  private readRunningTaskRows(): ComfyUITaskRow[] {
    return this.ctx.storage.sql.exec<ComfyUITaskRow>(
      `SELECT
         task_id,
         workflow_id,
         source,
         status,
         summary,
         input_json,
         prompt_id,
         r2_key,
         error_message,
         submit_error,
         submit_error_count,
         created_at,
         updated_at
       FROM ${COMFYUI_TASK_TABLE}
       WHERE status = ?
       ORDER BY created_at ASC, task_id ASC;`,
      'running',
    ).toArray();
  }

  private readQueuedTaskRows(): ComfyUITaskRow[] {
    return this.ctx.storage.sql.exec<ComfyUITaskRow>(
      `SELECT
         task_id,
         workflow_id,
         source,
         status,
         summary,
         input_json,
         prompt_id,
         r2_key,
         error_message,
         submit_error,
         submit_error_count,
         created_at,
         updated_at
       FROM ${COMFYUI_TASK_TABLE}
       WHERE status = ?
       ORDER BY created_at ASC, task_id ASC;`,
      'queued',
    ).toArray();
  }

  private updateTaskStatus(
    taskId: string,
    patch: {
      status?: ComfyUITaskStatus;
      promptId?: string | null;
      r2Key?: string | null;
      errorMessage?: string | null;
      submitError?: string | null;
      submitErrorCount?: number;
    },
  ): ComfyUITaskRow | null {
    return this.ctx.storage.transactionSync(() => {
      const current = this.readTaskRow(taskId);
      if (!current) return null;
      const next: ComfyUITaskRow = {
        ...current,
        status: patch.status ?? current.status,
        prompt_id: patch.promptId !== undefined ? patch.promptId : current.prompt_id,
        r2_key: patch.r2Key !== undefined ? patch.r2Key : current.r2_key,
        error_message: patch.errorMessage !== undefined ? patch.errorMessage : current.error_message,
        submit_error: patch.submitError !== undefined ? patch.submitError : current.submit_error,
        submit_error_count: patch.submitErrorCount !== undefined ? patch.submitErrorCount : current.submit_error_count,
        updated_at: new Date().toISOString(),
      };
      this.ctx.storage.sql.exec(
        `UPDATE ${COMFYUI_TASK_TABLE}
         SET status = ?, prompt_id = ?, r2_key = ?, error_message = ?, submit_error = ?, submit_error_count = ?, updated_at = ?
         WHERE task_id = ?;`,
        next.status,
        next.prompt_id,
        next.r2_key,
        next.error_message,
        next.submit_error,
        next.submit_error_count,
        next.updated_at,
        next.task_id,
      );
      return next;
    });
  }

  private serializeTaskStatus(row: ComfyUITaskRow): ComfyUITaskStatusResponse {
    const inputJson = JSON.parse(row.input_json);
    if (row.workflow_id === COMFYUI_SD15_T2I_WORKFLOW_ID) {
      const base = parseComfyUISD15T2IQueuedTask(inputJson);
      return {
        ...base,
        workflowId: 'sd15_t2i',
        status: row.status as ComfyUITaskStatus,
        promptId: row.prompt_id,
        r2Key: row.r2_key,
        errorMessage: row.error_message,
      };
    }
    if (row.workflow_id === 'wan22_t2v') {
      const base = parseComfyUIWan22T2VQueuedTask(inputJson);
      return {
        ...base,
        workflowId: 'wan22_t2v',
        status: row.status as ComfyUITaskStatus,
        promptId: row.prompt_id,
        r2Key: row.r2_key,
        errorMessage: row.error_message,
      };
    }
    const base = parseComfyUIWan22I2VQueuedTask(inputJson);
    return {
      ...base,
      workflowId: 'wan22_i2v',
      status: row.status as ComfyUITaskStatus,
      promptId: row.prompt_id,
      r2Key: row.r2_key,
      errorMessage: row.error_message,
    };
  }

  private async submitTaskToComfyUI(taskId: string): Promise<{ ok: true; promptId: string } | { ok: false; error: string }> {
    const baseUrl = this.env.COMFYUI_BASE_URL?.trim();
    console.log('[comfyui-do] submitTaskToComfyUI start', { taskId, baseUrl: baseUrl ? 'SET' : 'MISSING', envKeys: Object.keys(this.env) });
    if (!baseUrl) {
      console.error('[comfyui-do] COMFYUI_BASE_URL is not configured');
      return { ok: false, error: 'COMFYUI_BASE_URL is not configured' };
    }
    const row = this.readTaskRow(taskId);
    console.log('[comfyui-do] task row', { taskId, status: row?.status, workflow_id: row?.workflow_id });
    if (!row) return { ok: false, error: `Task ${taskId} not found` };
    if (row.status !== 'queued') {
      return { ok: false, error: `Task ${taskId} is in status ${row.status}, not queued` };
    }

    const inputJson = JSON.parse(row.input_json);
    const isI2V = row.workflow_id === 'wan22_i2v';
    const i2vTask = isI2V ? parseComfyUIWan22I2VQueuedTask(inputJson) : null;

    let workflow: object;
    if (row.workflow_id === COMFYUI_SD15_T2I_WORKFLOW_ID) {
      // Text-to-image: build the SD15 workflow directly from the stored input.
      const sd15Task = parseComfyUISD15T2IQueuedTask(inputJson);
      console.log('[comfyui-do] building SD15 workflow', { taskId, prompt: sd15Task.input.prompt.slice(0, 50) });
      workflow = buildSD15T2IWorkflow({
        taskId: sd15Task.taskId,
        input: {
          prompt: sd15Task.input.prompt,
          negativePrompt: sd15Task.input.negativePrompt,
          seed: sd15Task.input.seed,
          controls: sd15Task.input.controls as unknown as Record<string, unknown>,
        },
      }).workflow;
    } else if (isI2V && i2vTask) {
      const built = buildWan22I2VWorkflow(
        {
          taskId: i2vTask.taskId,
          workflowId: i2vTask.workflowId,
          input: {
            sourceImage: i2vTask.input.sourceImage,
            prompt: i2vTask.input.prompt,
            negativePrompt: i2vTask.input.negativePrompt,
            seed: i2vTask.input.seed,
            controls: i2vTask.input.controls,
          },
        },
        i2vTask.input.sourceImage.uploadName,
      );
      workflow = built.workflow;
    } else {
      const t2vInput = parseComfyUIWan22T2VQueuedTask(inputJson).input;
      const built = buildWan22T2VWorkflow(
        {
          taskId: row.task_id,
          workflowId: 'wan22_t2v',
          input: t2vInput,
        },
      );
      workflow = built.workflow;
    }

    try {
      const { promptId } = await submitToComfyUI(workflow, {
        baseUrl,
        clientId: this.env.COMFYUI_CLIENT_ID,
      });
      console.log('[comfyui-do] submitted', taskId, 'workflow', row.workflow_id, 'promptId', promptId);
      this.updateTaskStatus(taskId, { status: 'running', promptId });
      await this.scheduleNextPoll(COMFYUI_POLL_ALARM_MS);
      return { ok: true, promptId };
    } catch (error) {
      // Network blip / ComfyUI temporarily unreachable: keep task queued, log
      // the error, and schedule a retry alarm. The alarm re-attempts queued
      // submits. We only mark status=error after MAX_SUBMIT_RETRIES failures
      // to avoid permanent deadlocks on transient network issues.
      const message = error instanceof Error ? error.message : String(error);
      console.error('[comfyui-do] submitTaskToComfyUI failed for', taskId, 'workflow', row.workflow_id, '-', message);
      const retryCount = (row.submit_error_count ?? 0) + 1;
      const MAX_SUBMIT_RETRIES = 5;
      this.updateTaskStatus(taskId, {
        status: retryCount >= MAX_SUBMIT_RETRIES ? 'error' : 'queued',
        errorMessage: retryCount >= MAX_SUBMIT_RETRIES ? message : null,
        submitError: retryCount >= MAX_SUBMIT_RETRIES ? message : `submit retry ${retryCount}/${MAX_SUBMIT_RETRIES}: ${message}`,
        submitErrorCount: retryCount,
      });
      // Re-arm the alarm so the next poll re-attempts the submit.
      await this.scheduleNextPoll(COMFYUI_POLL_ALARM_MS);
      return { ok: false, error: message };
    }
  }

  private async scheduleNextPoll(delayMs: number): Promise<void> {
    try {
      await this.ctx.storage.setAlarm(Date.now() + delayMs);
    } catch (error) {
      console.error('[comfyui-do] failed to set alarm', error);
    }
  }

  private async pollRunningTasks(fetchImpl?: typeof fetch): Promise<void> {
    const baseUrl = this.env.COMFYUI_BASE_URL?.trim();
    if (!baseUrl) return;
    const running = this.readRunningTaskRows();
    if (running.length === 0) return;

    let anyStillPending = false;
    for (const row of running) {
      if (!row.prompt_id) {
        // Defensive: a running task without a prompt_id is in a bad state.
        this.updateTaskStatus(row.task_id, {
          status: 'error',
          errorMessage: 'Running task missing prompt_id',
        });
        continue;
      }
      const result = await getComfyUIHistory(row.prompt_id, { baseUrl, fetchImpl });
      if (result.status === 'pending' || result.status === 'missing') {
        anyStillPending = true;
        continue;
      }
      if (result.status === 'error') {
        this.updateTaskStatus(row.task_id, {
          status: 'error',
          errorMessage: result.errorMessage ?? 'ComfyUI /history reported error',
        });
        continue;
      }
      const filename = result.entry ? getFirstOutputFilename(result.entry) : null;
      if (!filename) {
        this.updateTaskStatus(row.task_id, {
          status: 'error',
          errorMessage: 'ComfyUI completed without an output filename',
        });
        continue;
      }
      let r2Key: string;
      try {
        r2Key = await this.uploadOutputToR2(baseUrl, filename, row.task_id, row.workflow_id, fetchImpl);
      } catch (error) {
        this.updateTaskStatus(row.task_id, {
          status: 'error',
          errorMessage: `R2 upload failed: ${error instanceof Error ? error.message : String(error)}`,
        });
        continue;
      }
      this.updateTaskStatus(row.task_id, {
        status: 'complete',
        r2Key,
        errorMessage: null,
      });
    }

    if (anyStillPending) {
      this.scheduleNextPoll(COMFYUI_POLL_ALARM_MS);
    }
  }

  private async uploadOutputToR2(
    baseUrl: string,
    filename: string,
    taskId: string,
    workflowId: string,
    fetchImpl?: typeof fetch,
  ): Promise<string> {
    const bucket = this.env.GS_ASSETS;
    const sourceUrl = buildComfyUIViewUrl(baseUrl, filename);
    const fetchImpl2 = fetchImpl ?? fetch;
    const response = await fetchImpl2(sourceUrl);
    if (!response.ok) {
      throw new Error(`ComfyUI /view ${filename} returned HTTP ${response.status}`);
    }
    const body = await response.arrayBuffer();
    if (body.byteLength === 0) {
      throw new Error(`ComfyUI /view ${filename} returned an empty body`);
    }
    // Image (sd15_t2i) outputs are PNG under images/; everything else (video) is webm under videos/.
    const isImage = workflowId === COMFYUI_SD15_T2I_WORKFLOW_ID;
    const r2Key = isImage ? `images/${taskId}.png` : `videos/${taskId}.webm`;
    await bucket.put(r2Key, body, {
      httpMetadata: { contentType: isImage ? 'image/png' : 'video/webm' },
    });
    return r2Key;
  }

  private upsertTask(nextTask: ComfyUIWan22I2VQueuedTask | ComfyUIWan22T2VQueuedTask | ComfyUISD15T2IQueuedTask): ComfyUIWan22I2VQueuedTask | ComfyUIWan22T2VQueuedTask | ComfyUISD15T2IQueuedTask {
    this.ctx.storage.sql.exec(
      `INSERT INTO ${COMFYUI_TASK_TABLE} (
         task_id,
         workflow_id,
         source,
         status,
         summary,
         input_json,
         created_at,
         updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(task_id) DO UPDATE SET
         workflow_id = excluded.workflow_id,
         source = excluded.source,
         status = excluded.status,
         summary = excluded.summary,
         input_json = excluded.input_json,
         created_at = excluded.created_at,
         updated_at = excluded.updated_at;`,
      nextTask.taskId,
      nextTask.workflowId,
      nextTask.source,
      nextTask.status,
      nextTask.summary,
      JSON.stringify(parseQueuedTaskState(nextTask)),
      nextTask.createdAt,
      nextTask.updatedAt,
    );
    return nextTask;
  }

  private async parseJsonBody(request: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
    try {
      return { ok: true, value: await request.json() as unknown };
    } catch {
      return { ok: false };
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/tasks' && request.method === 'GET') {
      return jsonResponse({
        tasks: this.readTaskRows().map((row) => this.serializeTaskStatus(row)),
      });
    }

    if (url.pathname === '/tasks' && request.method === 'PUT') {
      const parsed = await this.parseJsonBody(request);
      if (!parsed.ok) {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }

      let task: ComfyUIWan22I2VQueuedTask | ComfyUIWan22T2VQueuedTask | ComfyUISD15T2IQueuedTask;
      try {
        const raw = parsed.value as Record<string, unknown>;
        const workflowId = typeof raw.workflowId === 'string' ? raw.workflowId : '';
        if (workflowId === COMFYUI_SD15_T2I_WORKFLOW_ID) {
          task = parseComfyUISD15T2IQueuedTask(parsed.value);
        } else if (workflowId === 'wan22_t2v') {
          task = parseComfyUIWan22T2VQueuedTask(parsed.value);
        } else if (workflowId === 'wan22_i2v') {
          task = parseComfyUIWan22I2VQueuedTask(parsed.value);
        } else {
          return jsonResponse({ error: 'Unsupported workflowId' }, 400);
        }
      } catch (error) {
        return jsonResponse({ error: error instanceof Error ? error.message : 'Invalid task' }, 400);
      }
      const written = this.upsertTask(task);
      const submitResult = await this.submitTaskToComfyUI(written.taskId);
      const taskRow = this.readTaskRow(written.taskId);
      if (!taskRow) {
        return jsonResponse({ error: 'Task not found after submit' }, 500);
      }
      return jsonResponse({
        ...this.serializeTaskStatus(taskRow),
        submitError: submitResult.ok ? null : submitResult.error,
      });
    }

    if (url.pathname.startsWith('/tasks/') && request.method === 'GET') {
      const taskId = decodeURIComponent(url.pathname.slice('/tasks/'.length));
      if (!taskId) {
        return jsonResponse({ error: 'Missing task id' }, 400);
      }

      const taskRow = this.readTaskRow(taskId);
      if (!taskRow) {
        return jsonResponse({ error: 'Task not found' }, 404);
      }

      return jsonResponse(this.serializeTaskStatus(taskRow));
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }

  async alarm(): Promise<void> {
    // Re-attempt queued tasks whose initial (synchronous) submit failed.
    const queued = this.readQueuedTaskRows();
    for (const row of queued) {
      await this.submitTaskToComfyUI(row.task_id);
    }
    await this.pollRunningTasks();
  }
}
