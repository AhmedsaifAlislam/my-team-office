async function test() {
  const response = await fetch('http://localhost:3001/api/agents/agent-nour/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'تجربة' }),
  });

  const data = await response.json();
  console.log('Status:', response.status);
  console.log('Reply:', data.reply);
  console.log('Model:', data.modelUsed);
  console.log('Fallback:', data.usedFallback);
}

test().catch(console.error);