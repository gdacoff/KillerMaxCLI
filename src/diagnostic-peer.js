// An offline process fixture. No user command, plugin or model is executed.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [role,...args] = process.argv.slice(2);
  if (role === 'lead') {
    if (args[0]!=='-p' || args[2]!=='--output-format' || args[3]!=='stream-json' ||
        args[4]!=='--model' || args[5]!=='offline-lead' || !args[1].includes('sum.json')) throw Error('Lead arguments');
    const ticket = randomBytes(6).toString('hex');
    const response = 'Pass '+ticket+'. Sum numbers in input.json, write sum.json, check negative values.';
    // Deliberately omit the trailing newline to test the adapter's last-record path.
    process.stdout.write(JSON.stringify({event:'result',result:{response}}));
  } else if (role === 'coder') {
    const prompt = args[4] || '';
    const ticket = prompt.match(/Pass ([a-f0-9]{12})\./)?.[1];
    if (args.slice(0,4).join(' ') !== 'run -m offline-coder --' || !ticket ||
        !prompt.includes('Original Task:') || !prompt.includes('check negative values.')) throw Error('Coder handoff');
    const numbers = JSON.parse(readFileSync('input.json','utf8'));
    const sum = numbers.reduce((a,b)=>a+b,0);
    writeFileSync('sum.json',JSON.stringify({sum,ticket,pid:process.pid}),{flag:'wx'});
    process.stdout.write('Sum '+sum+'. Verified sum.json.');
  } else throw Error('Unknown fixture role');
}

