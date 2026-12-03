import { execSync } from 'child_process';

const answers = ['1', '1', '1', '1', '1', '1'];
const child = execSync('npx drizzle-kit generate', {
  input: answers.join('\n'),
  stdio: 'inherit',
  cwd: 'E:\\My First Lap\\MY WORKE\\Apps\\MY TEAM',
  encoding: 'utf-8',
});