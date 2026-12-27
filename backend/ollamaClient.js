/**
 * Sends a POST request to a local Ollama instance running llama3.2.
 * @param {string} prompt - The prompt text to generate a completion for.
 * @returns {Promise<string>} The response text from the LLM.
 */
async function generateFromOllama(prompt) {
  try {
    const ollamaHost = process.env.OLLAMA_HOST || 'http://localhost:11434';
    // Only ever call an http(s) Ollama endpoint (guards a mis-set env var
    // turning this into a request to some other scheme/service).
    const url = new URL('/api/generate', ollamaHost);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('OLLAMA_HOST must be an http(s) URL');
    }
    const response = await fetch(url, {
      signal: AbortSignal.timeout(120000),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'llama3.2',
        prompt: prompt,
        stream: false
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    return data.response;
  } catch (error) {
    console.error('Error generating from Ollama:', error);
    throw error;
  }
}

module.exports = { generateFromOllama };
