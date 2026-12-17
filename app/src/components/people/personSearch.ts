/** Search the names already visible in a list. Only @ searches are handle-specific. */
export function matchesPerson(query: string, nickname: string, username: string) {
  const term = query.trim().toLowerCase();
  return (
    !term ||
    username.toLowerCase().includes(term.replace(/^@/, '')) ||
    (!term.startsWith('@') && nickname.toLowerCase().includes(term))
  );
}
