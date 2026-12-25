import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildWan22I2VWorkflow,
  COMFYUI_WAN22_I2V_WORKFLOW_ID,
  parseComfyUIWan22I2VQueuedTask,
  type ComfyUIWan22I2VTask,
} from '../../worker/comfyui-task.ts';

test('I2V workflow builder maps canonical input fields to workflow placeholders', () => {
  const task = {
    taskId: 'task-123',
    workflowId: COMFYUI_WAN22_I2V_WORKFLOW_ID,
    input: {
      sourceImage: {
        r2Key: 'dragon.png',
        uploadName: 'dragon-upload.png',
      },
      prompt: 'A dragon in the sky',
      negativePrompt: 'blurry',
      seed: 42,
      controls: {
        width: 640,
        height: 360,
        length: 120,
        batchSize: 1,
        steps: 18,
        cfg: 4.5,
        shift: 8,
        samplerName: 'uni_pc',
        scheduler: 'simple',
        denoise: 1,
        fps: 24,
        quality: 90,
        lossless: false,
      },
    },
  } satisfies ComfyUIWan22I2VTask;

  const { workflow, filenamePrefix } = buildWan22I2VWorkflow(task, 'dragon-upload.png');
  const graph = workflow as Record<string, unknown>;
  const loadImage = graph['56'] as { inputs?: Record<string, unknown> };
  const promptNode = graph['6'] as { inputs?: Record<string, unknown> };
  const negativeNode = graph['7'] as { inputs?: Record<string, unknown> };
  const latentNode = graph['55'] as { inputs?: Record<string, unknown> };
  const samplerNode = graph['3'] as { inputs?: Record<string, unknown> };
  const modelSamplingNode = graph['48'] as { inputs?: Record<string, unknown> };
  const videoCombineNode = graph['28'] as { inputs?: Record<string, unknown> };

  assert.equal(filenamePrefix, 'Wan22_I2V_task-123');
  assert.equal(loadImage.inputs?.image, 'dragon-upload.png');
  assert.equal(promptNode.inputs?.text, 'A dragon in the sky');
  assert.equal(negativeNode.inputs?.text, 'blurry');
  assert.equal(latentNode.inputs?.width, 640);
  assert.equal(latentNode.inputs?.height, 360);
  assert.equal(latentNode.inputs?.length, 120);
  assert.equal(latentNode.inputs?.batch_size, 1);
  assert.equal(samplerNode.inputs?.steps, 18);
  assert.equal(samplerNode.inputs?.cfg, 4.5);
  assert.equal(samplerNode.inputs?.seed, 42);
  assert.equal(samplerNode.inputs?.sampler_name, 'uni_pc');
  assert.equal(samplerNode.inputs?.scheduler, 'simple');
  assert.equal(samplerNode.inputs?.denoise, 1);
  assert.equal(modelSamplingNode.inputs?.shift, 8);
  assert.equal(videoCombineNode.inputs?.frame_rate, 24);
});

test('parseComfyUIWan22I2VQueuedTask requires an image source', () => {
  const queuedTask = {
    taskId: 'adventure-summary-test',
    workflowId: COMFYUI_WAN22_I2V_WORKFLOW_ID,
    source: 'adventure_summary',
    status: 'queued',
    summary: 'A summary for the adventure log.',
    input: {
      prompt: 'A lantern-lit grove with drifting fireflies',
      negativePrompt: 'blurry, low quality',
      sourceImage: {
        r2Key: 'scenes/grove.png',
        uploadName: 'grove.png',
      },
      seed: 0,
      controls: {
        width: 832,
        height: 480,
        length: 240,
        batchSize: 1,
        steps: 20,
        cfg: 5,
        shift: 8,
        samplerName: 'uni_pc',
        scheduler: 'simple',
        denoise: 1,
        fps: 16,
        quality: 90,
        lossless: false,
      },
    },
    createdAt: '2026-05-22T06:10:41.296Z',
    updatedAt: '2026-05-22T06:10:41.296Z',
  };

  const parsed = parseComfyUIWan22I2VQueuedTask(queuedTask);
  assert.equal(parsed.taskId, 'adventure-summary-test');
  assert.equal(parsed.workflowId, COMFYUI_WAN22_I2V_WORKFLOW_ID);
  assert.equal(parsed.source, 'adventure_summary');
  assert.equal(parsed.status, 'queued');
  assert.deepEqual(parsed.input.sourceImage, {
    r2Key: 'scenes/grove.png',
    uploadName: 'grove.png',
  });
  assert.equal(parsed.input.prompt, 'A lantern-lit grove with drifting fireflies');

  assert.throws(
    () => parseComfyUIWan22I2VQueuedTask({
      ...queuedTask,
      input: { ...queuedTask.input, sourceImage: null },
    }),
    /task\.input\.sourceImage must be an object/,
  );
});
