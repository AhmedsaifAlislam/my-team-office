async function test() {
  const res = await fetch('http://127.0.0.1:31415/v1/chat/completions', {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': 'Bearer freellmapi-696f501e84b218ffb1227c08959a7928de241af88aa8764a'
    },
    body: JSON.stringify({ model: 'free-router', messages: [{ role: 'user', content: 'test' }], temperature: 0.4 }),
  });

  console.log('Status:', res.status);
  const data = await res.json();
  console.log('Data:', JSON.stringify(data, null, 2));
}

test().catch(console.error);