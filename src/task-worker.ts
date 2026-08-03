import { parentPort, threadId } from 'node:worker_threads';

interface SumTaskPayload {
  n: number;
}

interface WorkerTaskMessage<TPayload> {
  taskId: number;
  payload: TPayload;
}

interface SumTaskResult {
  taskId: number;
  threadId: number;
  n: number;
  sum: number;
  durationMs: number;
}

interface WorkerResponse<TResult> {
  taskId: number;
  result?: TResult;
  error?: string;
}

if (!parentPort) {
  throw new Error('task-worker.ts must be run as a Worker thread.');
}

function heavyTask(n: number): number {
  let sum = 0;

  for (let i = 1; i <= n; i++) {
    sum += i;
  }

  return sum;
}

parentPort.on('message', (task: WorkerTaskMessage<SumTaskPayload>) => {
  const startedAt = performance.now();

  try {
    const { taskId, payload } = task;

    if (!Number.isInteger(payload.n) || payload.n <= 0) {
      throw new Error(`Invalid n: ${payload.n}`);
    }

    const sum = heavyTask(payload.n);

    const response: WorkerResponse<SumTaskResult> = {
      taskId,
      result: {
        taskId,
        threadId,
        n: payload.n,
        sum,
        durationMs: performance.now() - startedAt
      }
    };

    parentPort!.postMessage(response);
  } catch (error) {
    const response: WorkerResponse<SumTaskResult> = {
      taskId: task.taskId,
      error: error instanceof Error ? error.message : String(error)
    };

    parentPort!.postMessage(response);
  }
});