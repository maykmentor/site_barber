#!/usr/bin/env node
// Gera o valor de ADMIN_PASSWORD_HASH (scrypt) para o painel.
//
//   node scripts/gerar-hash-senha.js
//
// A senha é digitada sem aparecer na tela e não é gravada em arquivo nenhum.
// --stdin lê a primeira linha de um pipe (para automação e testes).
const { createPasswordHash } = require('../api/_lib/admin-auth');

const MIN_LENGTH = 12;

// Modo "raw": o terminal não ecoa o que é digitado.
function readHidden(prompt, input = process.stdin, output = process.stderr) {
    return new Promise((resolve, reject) => {
        let value = '';
        const finish = () => {
            input.removeListener('data', onData);
            input.setRawMode(false);
            input.pause();
            output.write('\n');
        };
        const onData = chunk => {
            for (const char of chunk) {
                if (char === '\r' || char === '\n') {
                    finish();
                    resolve(value);
                    return;
                }
                if (char === '\u0003') {
                    finish();
                    reject(new Error('Cancelado.'));
                    return;
                }
                if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
                else if (char >= ' ') value += char;
            }
        };
        output.write(prompt);
        input.setRawMode(true);
        input.setEncoding('utf8');
        input.on('data', onData);
        input.resume();
    });
}

async function readPiped() {
    let text = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) text += chunk;
    return text.split(/\r?\n/)[0];
}

async function main() {
    let password;
    if (process.argv.includes('--stdin')) {
        password = await readPiped();
    } else if (process.stdin.isTTY) {
        password = await readHidden('Nova senha do painel: ');
        if (password !== await readHidden('Repita a senha: ')) throw new Error('As senhas não conferem.');
    } else {
        throw new Error('Este terminal mostraria a senha. Use o PowerShell ou o Prompt de Comando.');
    }

    if (password.length < MIN_LENGTH) throw new Error(`Use pelo menos ${MIN_LENGTH} caracteres.`);
    process.stdout.write(`${createPasswordHash(password)}\n`);
    process.stderr.write('Copie a linha acima para ADMIN_PASSWORD_HASH na Vercel. Trocar o hash encerra as sessões abertas.\n');
}

if (require.main === module) {
    main().catch(error => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    });
}

module.exports = { readHidden };
