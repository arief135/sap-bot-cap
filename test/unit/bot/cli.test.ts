// test-cli.ts - Run with `npx ts-node test-cli.ts`
import * as readline from "readline";
import { runAgentStateless } from "../../../srv/bot/agent.js";
import { ChatOllama } from "@langchain/ollama";
import { createAgent } from "langchain";

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
});

console.log("🤖 Local Agent CLI Starter. Type your message below:");

const DEFAULT_SYSTEM_PROMPT = `You are a helpful IT support assistant for this organization.
You can help users with:
- Resetting their account password
- Unlocking their account

Always ask for the user's employee ID or email before performing any action.
Be concise and professional. If you cannot help with something, say so clearly.`;


const llm = new ChatOllama({
    baseUrl: 'http://localhost:11434',
    model: 'qwen3.5:4b',
    temperature: 0.1,
});

// With tools: use LangGraph ReAct agent (supports bindTools / tool calling)
const agent = createAgent({ model: llm });

function askQuestion() {
    rl.question("\nYou: ", async (userInput) => {
        if (userInput.toLowerCase() === "exit") {
            rl.close();
            return;
        }

        try {
            console.log("Agent is thinking...");

            const reply = await runAgentStateless(
                DEFAULT_SYSTEM_PROMPT, // systemPrompt
                agent, // You need to create or import a ReactAgent instance here
                [], // history
                userInput
            );
            console.log(`Agent: ${reply}`);
        } catch (error) {
            console.error("Error executing agent:", error);
        }
        askQuestion();
    });
}

askQuestion();
