import comfyuiWorkflow from '../workflows/wan22_i2v_workflow.json' with { type: 'json' };
import comfyuiT2VWorkflow from '../workflows/wan22_t2v_workflow.json' with { type: 'json' };
import sd15T2IWorkflow from '../workflows/sd15_t2i_workflow.json' with { type: 'json' };

/** @internal Exported only for focused workflow contract tests. */
export const COMFYUI_WAN22_I2V_WORKFLOW_ID = 'wan22_i2v' as const;
const COMFYUI_WAN22_T2V_WORKFLOW_ID = 'wan22_t2v' as const;
export const COMFYUI_SD15_T2I_WORKFLOW_ID = 'sd15_t2i' as const;
const COMFYUI_SD15_T2I_WORKFLOW_TEMPLATE = sd15T2IWorkflow as Record<string, unknown>;
const COMFYUI_WAN22_I2V_TASK_SOURCE = 'adventure_summary' as const;
interface ComfyUISD15T2IControls {
  width: number;
  height: number;
  steps: number;
  cfg: number;
  samplerName: string;
  scheduler: string;
  denoise: number;
}

export interface ComfyUISD15T2IQueuedTask {
  taskId: string;
  workflowId: typeof COMFYUI_SD15_T2I_WORKFLOW_ID;
  source: typeof COMFYUI_WAN22_I2V_TASK_SOURCE;
  status: 'queued';
  summary: string;
  input: {
    prompt: string;
    negativePrompt: string;
    seed: number;
    controls: ComfyUISD15T2IControls;
  };
  createdAt: string;
  updatedAt: string;
}

export function parseComfyUISD15T2IQueuedTask(value: unknown): ComfyUISD15T2IQueuedTask {
  const task = requireRecord(value, 'task');
  const workflowId = requireString(task, 'workflowId', 'task');
  if (workflowId !== COMFYUI_SD15_T2I_WORKFLOW_ID) {
    throw new Error(`task.workflowId must be "${COMFYUI_SD15_T2I_WORKFLOW_ID}"`);
  }
  const source = requireString(task, 'source', 'task');
  if (source !== COMFYUI_WAN22_I2V_TASK_SOURCE) {
    throw new Error(`task.source must be "${COMFYUI_WAN22_I2V_TASK_SOURCE}"`);
  }
  const status = requireString(task, 'status', 'task');
  if (status !== 'queued') {
    throw new Error('task.status must be "queued"');
  }
  const input = requireRecord(task.input, 'task.input');
  const controls = requireRecord(input.controls, 'task.input.controls');
  return {
    taskId: requireString(task, 'taskId', 'task'),
    workflowId: COMFYUI_SD15_T2I_WORKFLOW_ID,
    source: COMFYUI_WAN22_I2V_TASK_SOURCE,
    status: 'queued',
    summary: requireString(task, 'summary', 'task'),
    input: {
      prompt: requireString(input, 'prompt', 'task.input'),
      negativePrompt: requireString(input, 'negativePrompt', 'task.input'),
      seed: requireNumber(input, 'seed', 'task.input'),
      controls: {
        width: requireNumber(controls, 'width', 'task.input.controls'),
        height: requireNumber(controls, 'height', 'task.input.controls'),
        steps: requireNumber(controls, 'steps', 'task.input.controls'),
        cfg: requireNumber(controls, 'cfg', 'task.input.controls'),
        samplerName: requireString(controls, 'samplerName', 'task.input.controls'),
        scheduler: requireString(controls, 'scheduler', 'task.input.controls'),
        denoise: requireNumber(controls, 'denoise', 'task.input.controls'),
      },
    },
    createdAt: requireString(task, 'createdAt', 'task'),
    updatedAt: requireString(task, 'updatedAt', 'task'),
  };
}

type ComfyUIWan22I2VWorkflowNodeReference = [string, number];

type ComfyUIWan22I2VWorkflowNodeInputValue =
  | string
  | number
  | boolean
  | null
  | ComfyUIWan22I2VWorkflowNodeReference
  | ComfyUIWan22I2VWorkflowNodeInputValue[]
  | { [key: string]: ComfyUIWan22I2VWorkflowNodeInputValue };

interface ComfyUIWan22I2VWorkflowNode {
  class_type: string;
  inputs: Record<string, ComfyUIWan22I2VWorkflowNodeInputValue>;
}

interface ComfyUIWan22I2VWorkflowSettings {
  prompt: string;
  negative_prompt: string;
  width: number;
  height: number;
  length: number;
  batch_size: number;
  steps: number;
  cfg: number;
  shift: number;
  sampler_name: string;
  scheduler: string;
  denoise: number;
  fps: number;
  quality: number;
  lossless: boolean;
}

export interface ComfyUIWan22I2VWorkflowTemplate {
  _settings: ComfyUIWan22I2VWorkflowSettings;
  [nodeId: string]: ComfyUIWan22I2VWorkflowSettings | ComfyUIWan22I2VWorkflowNode;
}

const COMFYUI_WAN22_I2V_WORKFLOW_TEMPLATE = comfyuiWorkflow as ComfyUIWan22I2VWorkflowTemplate;
const COMFYUI_WAN22_T2V_WORKFLOW_TEMPLATE = comfyuiT2VWorkflow as ComfyUIWan22I2VWorkflowTemplate;

interface ComfyUIWan22I2VSourceImage {
  r2Key: string;
  uploadName: string;
}

interface ComfyUIWan22I2VControls {
  width: number;
  height: number;
  length: number;
  batchSize: number;
  steps: number;
  cfg: number;
  shift: number;
  samplerName: string;
  scheduler: string;
  denoise: number;
  fps: number;
  quality: number;
  lossless: boolean;
}

interface ComfyUIWan22I2VTaskInput {
  sourceImage: ComfyUIWan22I2VSourceImage;
  prompt: string;
  negativePrompt: string;
  seed: number;
  controls: ComfyUIWan22I2VControls;
}

export interface ComfyUIWan22I2VTask {
  taskId: string;
  workflowId: typeof COMFYUI_WAN22_I2V_WORKFLOW_ID;
  input: ComfyUIWan22I2VTaskInput;
}

interface ComfyUIWan22I2VQueuedTaskInput {
  sourceImage: ComfyUIWan22I2VSourceImage;
  prompt: string;
  negativePrompt: string;
  seed: number;
  controls: ComfyUIWan22I2VControls;
}

export interface ComfyUIWan22I2VQueuedTask {
  taskId: string;
  workflowId: typeof COMFYUI_WAN22_I2V_WORKFLOW_ID;
  source: typeof COMFYUI_WAN22_I2V_TASK_SOURCE;
  status: 'queued';
  summary: string;
  input: ComfyUIWan22I2VQueuedTaskInput;
  createdAt: string;
  updatedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${path} must be an object`);
  }
  return value;
}

function requireString(value: Record<string, unknown>, key: string, path: string): string {
  const current = value[key];
  if (typeof current !== 'string' || current.trim().length === 0) {
    throw new Error(`${path}.${key} must be a non-empty string`);
  }
  return current;
}

function requireNumber(value: Record<string, unknown>, key: string, path: string): number {
  const current = value[key];
  if (typeof current !== 'number' || !Number.isFinite(current)) {
    throw new Error(`${path}.${key} must be a finite number`);
  }
  return current;
}

function requireBoolean(value: Record<string, unknown>, key: string, path: string): boolean {
  const current = value[key];
  if (typeof current !== 'boolean') {
    throw new Error(`${path}.${key} must be a boolean`);
  }
  return current;
}

function requireSourceImage(value: unknown, path: string): ComfyUIWan22I2VSourceImage {
  const sourceImage = requireRecord(value, path);
  return {
    r2Key: requireString(sourceImage, 'r2Key', path),
    uploadName: requireString(sourceImage, 'uploadName', path),
  };
}

export function parseComfyUIWan22I2VQueuedTask(value: unknown): ComfyUIWan22I2VQueuedTask {
  const task = requireRecord(value, 'task');
  const workflowId = requireString(task, 'workflowId', 'task');
  if (workflowId !== COMFYUI_WAN22_I2V_WORKFLOW_ID) {
    throw new Error(`task.workflowId must be "${COMFYUI_WAN22_I2V_WORKFLOW_ID}"`);
  }

  const source = requireString(task, 'source', 'task');
  if (source !== COMFYUI_WAN22_I2V_TASK_SOURCE) {
    throw new Error(`task.source must be "${COMFYUI_WAN22_I2V_TASK_SOURCE}"`);
  }

  const status = requireString(task, 'status', 'task');
  if (status !== 'queued') {
    throw new Error('task.status must be "queued"');
  }

  const input = requireRecord(task.input, 'task.input');
  const controls = requireRecord(input.controls, 'task.input.controls');

  return {
    taskId: requireString(task, 'taskId', 'task'),
    workflowId: COMFYUI_WAN22_I2V_WORKFLOW_ID,
    source: COMFYUI_WAN22_I2V_TASK_SOURCE,
    status: 'queued',
    summary: requireString(task, 'summary', 'task'),
    input: {
      sourceImage: requireSourceImage(input.sourceImage, 'task.input.sourceImage'),
      prompt: requireString(input, 'prompt', 'task.input'),
      negativePrompt: requireString(input, 'negativePrompt', 'task.input'),
      seed: requireNumber(input, 'seed', 'task.input'),
      controls: {
        width: requireNumber(controls, 'width', 'task.input.controls'),
        height: requireNumber(controls, 'height', 'task.input.controls'),
        length: requireNumber(controls, 'length', 'task.input.controls'),
        batchSize: requireNumber(controls, 'batchSize', 'task.input.controls'),
        steps: requireNumber(controls, 'steps', 'task.input.controls'),
        cfg: requireNumber(controls, 'cfg', 'task.input.controls'),
        shift: requireNumber(controls, 'shift', 'task.input.controls'),
        samplerName: requireString(controls, 'samplerName', 'task.input.controls'),
        scheduler: requireString(controls, 'scheduler', 'task.input.controls'),
        denoise: requireNumber(controls, 'denoise', 'task.input.controls'),
        fps: requireNumber(controls, 'fps', 'task.input.controls'),
        quality: requireNumber(controls, 'quality', 'task.input.controls'),
        lossless: requireBoolean(controls, 'lossless', 'task.input.controls'),
      },
    },
    createdAt: requireString(task, 'createdAt', 'task'),
    updatedAt: requireString(task, 'updatedAt', 'task'),
  };
}

export function buildWan22I2VWorkflow(
  task: ComfyUIWan22I2VTask,
  imageName: string,
  template: ComfyUIWan22I2VWorkflowTemplate = COMFYUI_WAN22_I2V_WORKFLOW_TEMPLATE,
): { workflow: object; filenamePrefix: string } {
  let clonedWorkflow: object;
  try {
    clonedWorkflow = JSON.parse(JSON.stringify(template));
  } catch (err) {
    throw new Error(`Failed to clone workflow JSON: ${err instanceof Error ? err.message : err}`);
  }

  delete (clonedWorkflow as Record<string, unknown>)._settings;

  const filenamePrefix = `Wan22_I2V_${task.taskId}`;
  const replacements: Record<string, string | number | boolean> = {
    '{{IMAGE_NAME}}': imageName,
    '{{PROMPT}}': task.input.prompt,
    '{{NEGATIVE_PROMPT}}': task.input.negativePrompt,
    '{{SEED}}': task.input.seed,
    '{{FILENAME_PREFIX}}': filenamePrefix,
    '{{WIDTH}}': task.input.controls.width,
    '{{HEIGHT}}': task.input.controls.height,
    '{{LENGTH}}': task.input.controls.length,
    '{{BATCH_SIZE}}': task.input.controls.batchSize,
    '{{STEPS}}': task.input.controls.steps,
    '{{CFG}}': task.input.controls.cfg,
    '{{SHIFT}}': task.input.controls.shift,
    '{{SAMPLER_NAME}}': task.input.controls.samplerName,
    '{{SCHEDULER}}': task.input.controls.scheduler,
    '{{DENOISE}}': task.input.controls.denoise,
    '{{FPS}}': task.input.controls.fps,
    '{{QUALITY}}': task.input.controls.quality,
    '{{LOSSLESS}}': task.input.controls.lossless,
  };

  let raw = JSON.stringify(clonedWorkflow);
  for (const [placeholder, value] of Object.entries(replacements)) {
    raw = raw.replace(new RegExp(`"${placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'g'), JSON.stringify(value));
  }

  let workflow: object;
  try {
    workflow = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Failed to parse workflow JSON: ${err instanceof Error ? err.message : err}. Raw length: ${raw.length}`);
  }

  return { workflow, filenamePrefix };
}

// ---------------------------------------------------------------------------
// Wan22 T2V (text-to-video) has its own explicit workflow contract.
// ---------------------------------------------------------------------------

type ComfyUIWan22T2VTaskInput = Omit<ComfyUIWan22I2VTaskInput, 'sourceImage'>;

export interface ComfyUIWan22T2VTask {
  taskId: string;
  workflowId: typeof COMFYUI_WAN22_T2V_WORKFLOW_ID;
  input: ComfyUIWan22T2VTaskInput;
}

export interface ComfyUIWan22T2VQueuedTask {
  taskId: string;
  workflowId: typeof COMFYUI_WAN22_T2V_WORKFLOW_ID;
  source: typeof COMFYUI_WAN22_I2V_TASK_SOURCE;
  status: 'queued';
  summary: string;
  input: ComfyUIWan22T2VTaskInput;
  createdAt: string;
  updatedAt: string;
}

export function parseComfyUIWan22T2VQueuedTask(value: unknown): ComfyUIWan22T2VQueuedTask {
  const task = requireRecord(value, 'task');
  const workflowId = requireString(task, 'workflowId', 'task');
  if (workflowId !== COMFYUI_WAN22_T2V_WORKFLOW_ID) {
    throw new Error(`task.workflowId must be "${COMFYUI_WAN22_T2V_WORKFLOW_ID}"`);
  }

  const source = requireString(task, 'source', 'task');
  if (source !== COMFYUI_WAN22_I2V_TASK_SOURCE) {
    throw new Error(`task.source must be "${COMFYUI_WAN22_I2V_TASK_SOURCE}"`);
  }

  const status = requireString(task, 'status', 'task');
  if (status !== 'queued') {
    throw new Error('task.status must be "queued"');
  }

  const input = requireRecord(task.input, 'task.input');
  if ('sourceImage' in input) {
    // T2V tasks must not carry a sourceImage. If a caller sent one, treat
    // it as a malformed payload rather than silently dropping it.
    throw new Error('task.input must not contain sourceImage for wan22_t2v');
  }
  const controls = requireRecord(input.controls, 'task.input.controls');

  return {
    taskId: requireString(task, 'taskId', 'task'),
    workflowId: COMFYUI_WAN22_T2V_WORKFLOW_ID,
    source: COMFYUI_WAN22_I2V_TASK_SOURCE,
    status: 'queued',
    summary: requireString(task, 'summary', 'task'),
    input: {
      prompt: requireString(input, 'prompt', 'task.input'),
      negativePrompt: requireString(input, 'negativePrompt', 'task.input'),
      seed: requireNumber(input, 'seed', 'task.input'),
      controls: {
        width: requireNumber(controls, 'width', 'task.input.controls'),
        height: requireNumber(controls, 'height', 'task.input.controls'),
        length: requireNumber(controls, 'length', 'task.input.controls'),
        batchSize: requireNumber(controls, 'batchSize', 'task.input.controls'),
        steps: requireNumber(controls, 'steps', 'task.input.controls'),
        cfg: requireNumber(controls, 'cfg', 'task.input.controls'),
        shift: requireNumber(controls, 'shift', 'task.input.controls'),
        samplerName: requireString(controls, 'samplerName', 'task.input.controls'),
        scheduler: requireString(controls, 'scheduler', 'task.input.controls'),
        denoise: requireNumber(controls, 'denoise', 'task.input.controls'),
        fps: requireNumber(controls, 'fps', 'task.input.controls'),
        quality: requireNumber(controls, 'quality', 'task.input.controls'),
        lossless: requireBoolean(controls, 'lossless', 'task.input.controls'),
      },
    },
    createdAt: requireString(task, 'createdAt', 'task'),
    updatedAt: requireString(task, 'updatedAt', 'task'),
  };
}

export function buildWan22T2VWorkflow(
  task: ComfyUIWan22T2VTask,
  template: ComfyUIWan22I2VWorkflowTemplate = COMFYUI_WAN22_T2V_WORKFLOW_TEMPLATE,
): { workflow: object; filenamePrefix: string } {
  let clonedWorkflow: object;
  try {
    clonedWorkflow = JSON.parse(JSON.stringify(template));
  } catch (err) {
    throw new Error(`Failed to clone workflow JSON: ${err instanceof Error ? err.message : err}`);
  }

  delete (clonedWorkflow as Record<string, unknown>)._settings;

  const filenamePrefix = `Wan22_T2V_${task.taskId}`;
  const replacements: Record<string, string | number | boolean> = {
    '{{PROMPT}}': task.input.prompt,
    '{{NEGATIVE_PROMPT}}': task.input.negativePrompt,
    '{{SEED}}': task.input.seed,
    '{{FILENAME_PREFIX}}': filenamePrefix,
    '{{WIDTH}}': task.input.controls.width,
    '{{HEIGHT}}': task.input.controls.height,
    '{{LENGTH}}': task.input.controls.length,
    '{{BATCH_SIZE}}': task.input.controls.batchSize,
    '{{STEPS}}': task.input.controls.steps,
    '{{CFG}}': task.input.controls.cfg,
    '{{SHIFT}}': task.input.controls.shift,
    '{{SAMPLER_NAME}}': task.input.controls.samplerName,
    '{{SCHEDULER}}': task.input.controls.scheduler,
    '{{DENOISE}}': task.input.controls.denoise,
    '{{FPS}}': task.input.controls.fps,
    '{{QUALITY}}': task.input.controls.quality,
    '{{LOSSLESS}}': task.input.controls.lossless,
  };

  let raw = JSON.stringify(clonedWorkflow);
  for (const [placeholder, value] of Object.entries(replacements)) {
    raw = raw.replace(new RegExp(`"${placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'g'), JSON.stringify(value));
  }

  let workflow: object;
  try {
    workflow = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Failed to parse workflow JSON: ${err instanceof Error ? err.message : err}. Raw length: ${raw.length}`);
  }

  return { workflow, filenamePrefix };
}

export function buildSD15T2IWorkflow(
  task: { taskId: string; input: { prompt: string; negativePrompt?: string; seed?: number; controls: Record<string, unknown> } },
): { workflow: object; filenamePrefix: string } {
  const clonedWorkflow = JSON.parse(JSON.stringify(COMFYUI_SD15_T2I_WORKFLOW_TEMPLATE));
  const filenamePrefix = `SD15_T2I_${task.taskId}`;
  const replacements: Record<string, string | number | boolean> = {
    '{{PROMPT}}': task.input.prompt,
    '{{NEGATIVE_PROMPT}}': task.input.negativePrompt ?? 'low quality, blurry',
    '{{SEED}}': task.input.seed ?? Math.floor(Math.random() * 1e9),
    '{{WIDTH}}': (task.input.controls.width as number) ?? 512,
    '{{HEIGHT}}': (task.input.controls.height as number) ?? 512,
    '{{STEPS}}': (task.input.controls.steps as number) ?? 20,
    '{{CFG}}': (task.input.controls.cfg as number) ?? 7,
    '{{SAMPLER_NAME}}': (task.input.controls.samplerName as string) ?? 'euler',
    '{{SCHEDULER}}': (task.input.controls.scheduler as string) ?? 'normal',
    '{{DENOISE}}': (task.input.controls.denoise as number) ?? 1,
    '{{FILENAME_PREFIX}}': filenamePrefix,
  };

  let raw = JSON.stringify(clonedWorkflow);
  for (const [placeholder, value] of Object.entries(replacements)) {
    raw = raw.replace(new RegExp(`"${placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'g'), JSON.stringify(value));
  }

  return { workflow: JSON.parse(raw), filenamePrefix };
}
