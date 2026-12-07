import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

async function main() {
  const input = createReadStream('Editor.log', {
    encoding: 'utf8',
  });

  const rl = createInterface({
    input,
    crlfDelay: Infinity,
    terminal: false,
  });

  // 单独记录输入流错误，结束后向调用方报告。
  let inputError: Error | undefined;

  input.on('error', (error) => {
    inputError = error;
    rl.close();
  });

  let lineNumber = 0;
  let errorCount = 0;

  try {
    for await (const line of rl) {
      lineNumber++;

      if (/\berror\b/i.test(line)) {
        errorCount++;
        console.log(`${lineNumber}: ${line}`);
      }
    }

    if (inputError) {
      throw inputError;
    }

    console.log(`总行数：${lineNumber}`);
    console.log(`包含 error 的行数：${errorCount}`);
  } finally {
    rl.close();
    input.destroy();
  }
}

main().catch((error) => {
  console.error('日志扫描失败：', error.message);
  process.exitCode = 1;
});