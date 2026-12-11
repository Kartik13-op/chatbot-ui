# Chatbot UI

I made my own intelligent UI that lets a model output HTML, then renders each answer with a premade CSS library. The goal is to make concepts easier to understand with clear headings, readable sections, visual panels, and interactive controls when they help. I made it for research, study, and exploring topics that are easier to learn by seeing them.

## What I built

The browser app sends your prompt to a model provider and asks for a complete HTML answer. It injects the bundled CSS library into that answer and displays it in the chat. When an interaction helps, the model can include inline JavaScript for local controls such as sliders and buttons. Generated answers run in an isolated frame; their scripts cannot access the app's saved API key, and the content policy blocks fetch and other connection requests.

My mouse test is a good example. I asked, "How does a computer mouse work?" It returned an easy-to-follow visual explanation and an interactive playground. You can move the pointer in the play area, change the sensitivity slider, and reset the counters to see how movement becomes X/Y deltas and a mouse report.

## Showcases

### Visual explanation

![A model-generated visual explanation of how a computer mouse works](images/ai-output.png)

### Interactive playground

![An interactive mouse movement playground with a sensitivity slider and live counters](images/interractive-output.png)

## Run it locally

The app has no package manager or third-party JavaScript dependencies. Python 3 is needed to run the included local server and NVIDIA NIM proxy.

1. Clone or download this repository.
2. Open a terminal in the project folder.
3. Start the local server:

   ```powershell
   python serve_proxy.py
   ```

   The server prints its local address and listens on port `8787` by default. You can pass a port number, for example `python serve_proxy.py 8888`.
4. Open [http://127.0.0.1:8787/](http://127.0.0.1:8787/) in your browser.
5. Open **Settings**, choose a provider, enter its API key and model, then save.

The local server also provides the CORS proxy used by the NVIDIA NIM preset. Other providers are called directly from the browser, so their endpoint must allow browser requests from this app's origin. Local Ollama and LM Studio endpoints are available in the provider list when those services are running.

## Providers

| Provider | Default model | Request route |
| --- | --- | --- |
| OpenAI | `gpt-4o-mini` | Direct from browser |
| NVIDIA NIM | `nvidia/llama-3.1-70b-instruct` | Local proxy at `http://127.0.0.1:8787/nim/v1` |
| OpenRouter | `openai/gpt-4o-mini` | Direct from browser |
| Groq | `llama-3.3-70b-versatile` | Direct from browser |
| Together AI | `meta-llama/Llama-3.3-70B-Instruct-Turbo` | Direct from browser |
| Mistral | `mistral-small-latest` | Direct from browser |
| Ollama (local) | `llama3.1` | Direct to `http://localhost:11434/v1` |
| LM Studio (local) | `local-model` | Direct to `http://localhost:1234/v1` |
| Anthropic | `claude-sonnet-4-5` | Direct from browser using the Messages API |

You can change the model and base URL in **Settings**. The app has a **Discover models** option for compatible providers.

## Local data and API keys

The API key, provider settings, and saved chats are stored in this browser's local storage for the app's origin. The key is sent to the selected provider in the request header. For NVIDIA NIM, the local proxy forwards that header to NVIDIA. Do not publish your API key or commit it to this repository. Use **Settings > Clear key** to remove the saved key and the **x** beside a chat to delete it. Browser site-data controls can also remove this app's stored settings and chat history.

## Project files

```text
.
|-- app.css        # Chat interface styles
|-- app.js         # Provider requests, HTML rendering, CSS library, and local chat history
|-- index.html     # App page and settings UI
|-- serve_proxy.py # Local static server and NVIDIA NIM CORS proxy
`-- images/        # README showcase screenshots
```

## How a response is rendered

```mermaid
flowchart LR
    User[Your prompt] --> Browser[index.html and app.js]
    Browser -->|API request| Provider[Selected model provider]
    Provider -->|HTML response| Browser
    Browser -->|Inject bundled CSS| Frame[Isolated answer frame]
    Frame -->|Height updates| Browser
    Browser -->|Save chats| Storage[(Browser local storage)]
```

The built-in style guide is included in the model's system prompt. Use the **View model's CSS** button in the top bar to read the class guide and inspect the bundled stylesheet.