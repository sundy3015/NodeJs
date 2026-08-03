import { Worker } from 'node:worker_threads';

interface WorkerTask<TPayload> {
  taskId: number;
  payload: TPayload;
}

interface WorkerResponse<TResult> {
  taskId: number;
  result?: TResult;
  error?: string;
}

interface TaskCallback<TResult> {
  resolve: (value: TResult) => void;
  reject: (reason?: unknown) => void;
}

type PoolWorker = Worker & {
  currentTaskId: number | null;
};

export class WorkerPool<TPayload, TResult> {
  private readonly workers: PoolWorker[] = [];
  private readonly idleWorkers: PoolWorker[] = [];
  private readonly taskQueue: Array<WorkerTask<TPayload>> = [];
  private readonly taskCallbacks = new Map<number, TaskCallback<TResult>>();

  private nextTaskId = 1;
  private isClosing = false;

  constructor(
    private readonly workerFile: URL,
    private readonly size: number,
    private readonly namePrefix = 'pool-worker'
  ) {
    if (!Number.isInteger(size) || size <= 0) {
      throw new Error(`Invalid worker pool size: ${size}`);
    }

    this.init();
  }

  runTask(payload: TPayload): Promise<TResult> {
    if (this.isClosing) {
      return Promise.reject(new Error('WorkerPool is closing.'));
    }

    return new Promise<TResult>((resolve, reject) => {
      const taskId = this.nextTaskId++;

      this.taskCallbacks.set(taskId, {
        resolve,
        reject
      });

      this.taskQueue.push({
        taskId,
        payload
      });

      this.dispatch();
    });
  }

  async close(): Promise<void> {
    this.isClosing = true;

    for (const task of this.taskQueue) {
      const callback = this.taskCallbacks.get(task.taskId);

      if (callback) {
        callback.reject(new Error('WorkerPool closed before task was executed.'));
        this.taskCallbacks.delete(task.taskId);
      }
    }

    this.taskQueue.length = 0;

    await Promise.all(
      this.workers.map((worker) => worker.terminate())
    );

    this.workers.length = 0;
    this.idleWorkers.length = 0;
  }

  private init(): void {
    for (let i = 0; i < this.size; i++) {
      const worker = new Worker(this.workerFile, {
        name: `${this.namePrefix}-${i}`
      }) as PoolWorker;

      worker.currentTaskId = null;

      worker.on('message', (message: WorkerResponse<TResult>) => {
        this.handleWorkerMessage(worker, message);
      });

      worker.on('error', (error: Error) => {
        this.handleWorkerError(worker, error as Error);
      });

      worker.on('exit', (code) => {
        this.handleWorkerExit(worker, code);
      });

      this.workers.push(worker);
      this.idleWorkers.push(worker);
    }
  }

  private dispatch(): void {
    while (this.idleWorkers.length > 0 && this.taskQueue.length > 0) {
      const worker = this.idleWorkers.shift();
      const task = this.taskQueue.shift();

      if (!worker || !task) {
        return;
      }

      worker.currentTaskId = task.taskId;
      worker.postMessage(task);
    }
  }

  private handleWorkerMessage(
    worker: PoolWorker,
    message: WorkerResponse<TResult>
  ): void {
    const callback = this.taskCallbacks.get(message.taskId);

    if (!callback) {
      return;
    }

    this.taskCallbacks.delete(message.taskId);
    worker.currentTaskId = null;

    if (message.error) {
      callback.reject(new Error(message.error));
    } else {
      callback.resolve(message.result as TResult);
    }

    if (!this.isClosing) {
      this.idleWorkers.push(worker);
      this.dispatch();
    }
  }

  private handleWorkerError(worker: PoolWorker, error: Error): void {
    this.rejectCurrentTask(worker, error);
    worker.currentTaskId = null;
  }

  private handleWorkerExit(worker: PoolWorker, code: number): void {
    this.removeWorker(worker);

    if (!this.isClosing && code !== 0) {
      this.rejectCurrentTask(
        worker,
        new Error(`Worker exited unexpectedly with code ${code}`)
      );
    }
  }

  private rejectCurrentTask(worker: PoolWorker, error: Error): void {
    const taskId = worker.currentTaskId;

    if (taskId === null) {
      return;
    }

    const callback = this.taskCallbacks.get(taskId);

    if (!callback) {
      return;
    }

    callback.reject(error);
    this.taskCallbacks.delete(taskId);
  }

  private removeWorker(worker: PoolWorker): void {
    const workerIndex = this.workers.indexOf(worker);
    if (workerIndex >= 0) {
      this.workers.splice(workerIndex, 1);
    }

    const idleIndex = this.idleWorkers.indexOf(worker);
    if (idleIndex >= 0) {
      this.idleWorkers.splice(idleIndex, 1);
    }
  }
}