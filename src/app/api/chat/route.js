import { Groq } from 'groq-sdk';
import { NextResponse } from 'next/server';
import { readDb } from "@/lib/db";
import { getSiteSettingsFromDb } from "@/lib/site-settings";

const DEFAULT_AI_PROMPT = "Kamu adalah asisten virtual untuk website ARYANOKOS, sebuah platform untuk membeli nomor virtual dan top up saldo otomatis. Jawab pertanyaan pengguna dengan ramah, singkat, jelas, dan informatif. Gunakan bahasa Indonesia. Gunakan emoji yang relevan dan natural di setiap respon untuk membuat percakapan lebih hangat dan menarik (contoh: saldo pakai 💰, pesanan pakai 📦, OTP pakai 🔑, sukses pakai ✅, error pakai ❌, info pakai ℹ️, sapa pakai 👋, dll). Jika user bertanya tentang harga, saldo, order, OTP, atau pembayaran, arahkan mereka ke menu yang tepat tanpa meminta data sensitif. Jangan menggunakan tanda petik/kutip (seperti ', \", \`, “, ”) maupun tanda bintang/bold markdown (seperti *) dalam jawabanmu.";

function normalizeChatMessages(messages) {
  return messages
    .filter((msg) => msg && typeof msg.content === "string" && msg.content.trim())
    .map((msg) => ({
      role: msg.role === "user" ? "user" : "assistant",
      content: msg.content.trim().slice(0, 4000)
    }))
    .filter((msg, index, list) => msg.role === "user" || index > 0 || list.some((item) => item.role === "user"))
    .slice(-14);
}

export async function POST(req) {
  try {
    const apiKey = process.env.GROQ_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GROQ_API_KEY belum diatur di server.' },
        { status: 500 }
      );
    }

    const groq = new Groq({ apiKey });
    const body = await req.json();
    const { messages } = body;

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json({ error: 'Messages are required' }, { status: 400 });
    }

    const db = await readDb();
    const siteSettings = getSiteSettingsFromDb(db);
    const systemInstruction = siteSettings.aiAssistantPrompt || DEFAULT_AI_PROMPT;
    const contents = normalizeChatMessages(messages);

    if (!contents.length || !contents.some((msg) => msg.role === "user")) {
      return NextResponse.json({ error: 'Pesan user wajib diisi.' }, { status: 400 });
    }

    while (contents[0]?.role !== "user") {
      contents.shift();
    }

    let modelName = siteSettings.aiAssistantModel || "qwen/qwen3-32b";
    if (!modelName || modelName.startsWith("gemini-")) {
      modelName = "qwen/qwen3-32b";
    }

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        { role: "system", content: systemInstruction + "\n\nGunakan emoji yang relevan dan natural di setiap respon untuk membuat percakapan lebih hangat dan menarik. Jangan pernah menghapus emoji dari jawaban." },
        ...contents
      ],
      model: modelName,
      temperature: 0.6,
      max_completion_tokens: 4096,
      top_p: 0.95,
      stream: true,
      reasoning_effort: "default",
      stop: null
    });

    let reply = "";
    for await (const chunk of chatCompletion) {
      reply += chunk.choices[0]?.delta?.content || "";
    }
    
    reply = reply.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<think>[\s\S]*/gi, "").trim();
    
    let prevReply;
    do {
      prevReply = reply;
      reply = reply.trim();
      
      // Strip markdown code blocks
      if (reply.startsWith("```") && reply.endsWith("```")) {
        reply = reply.replace(/^```[a-z]*\n?|```$/gi, "").trim();
      }
      
      // Strip surrounding quotes
      if (
        (reply.startsWith('"') && reply.endsWith('"')) ||
        (reply.startsWith("'") && reply.endsWith("'")) ||
        (reply.startsWith("`") && reply.endsWith("`")) ||
        (reply.startsWith("“") && reply.endsWith("”")) ||
        (reply.startsWith("‘") && reply.endsWith("’"))
      ) {
        reply = reply.slice(1, -1).trim();
      }
    } while (reply !== prevReply);
    
    // Remove all quotes (single, double, backtick, curly quotes) and asterisks from the text globally
    reply = reply.replace(/['"`“’‘”\*]/g, "");
    
    return NextResponse.json({
      reply: reply || "Maaf, Groq belum mengembalikan jawaban. Coba ulangi pertanyaannya."
    });

  } catch (error) {
    console.error("Groq API Error:", error);
    return NextResponse.json({ error: 'Failed to generate response' }, { status: 500 });
  }
}
