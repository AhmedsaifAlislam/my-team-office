async function test() {
  const res = await fetch('http://localhost:3002/api/agents');
  const data = await res.json();
  console.log(JSON.stringify(data.agents[0], null, 2));
}

test().catch(console.error);