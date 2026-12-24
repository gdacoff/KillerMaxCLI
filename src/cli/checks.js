export async function runCheck(type, workspacePath) {
  if (type === 'audit') {
    const { auditWebPage } = await import('../browser/auditor.js');
    const { passed, errors } = await auditWebPage(workspacePath);
    return {ok:passed, text:passed ? 'Проверка интерфейса пройдена.' : errors.join('\n')};
  }
  const { CodeCourt } = await import('../court/codeCourt.js');
  const { verdict, summary, issues } = await new CodeCourt().judge({workspacePath});
  return {ok:verdict !== 'REVIEW', text:[summary,...issues].join('\n')};
}
