import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

console.log('FREELLM_API_KEY length:', process.env.FREELLM_API_KEY?.length);
console.log('FREELLM_BASE_URL:', process.env.FREELLM_BASE_URL);