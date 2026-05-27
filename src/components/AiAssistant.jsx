"use client";

import { useEffect, useRef, useState } from "react";
import useSiteSettings from "@/hooks/useSiteSettings";

function RobotIcon({ className = "" }) {
  return <i className={`bi bi-robot ${className}`} aria-hidden="true" />;
}

function CloseIcon({ className = "" }) {
  return <i className={`bi bi-x-lg ${className}`} aria-hidden="true" />;
}

function ChatIcon({ className = "" }) {
  return <i className={`bi bi-chat-dots-fill ${className}`} aria-hidden="true" />;
}

function SendIcon({ className = "" }) {
  return <i className={`bi bi-send-fill ${className}`} aria-hidden="true" />;
}

function renderInlineFormatting(text) {
  return text
    .split(/(\*\*.+?\*\*)/g)
    .filter(Boolean)
    .map((part, index) => {
      const isBold = part.startsWith("**") && part.endsWith("**") && part.length > 4;

      if (isBold) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }

      return <span key={index}>{part}</span>;
    });
}

function renderMessageContent(message) {
  if (typeof message.content !== "string") {
    return message.content;
  }

  const lines = message.content.replace(/\r\n/g, "\n").split("\n");
  const content = [];
  let paragraph = [];
  let list = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;

    content.push(
      <p key={`p-${content.length}`} className="kv-ai-rich-paragraph">
        {renderInlineFormatting(paragraph.join(" "))}
      </p>
    );
    paragraph = [];
  };

  const flushList = () => {
    if (!list?.items.length) return;

    const Tag = list.type;
    content.push(
      <Tag key={`list-${content.length}`} className="kv-ai-rich-list">
        {list.items.map((item, index) => (
          <li key={`${list.type}-${index}`}>{renderInlineFormatting(item)}</li>
        ))}
      </Tag>
    );
    list = null;
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      flushList();
      return;
    }

    const orderedMatch = line.match(/^\d+[\.\)]\s+(.*)$/);
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);

    if (orderedMatch) {
      flushParagraph();
      if (list?.type !== "ol") {
        flushList();
        list = { type: "ol", items: [] };
      }
      list.items.push(orderedMatch[1]);
      return;
    }

    if (bulletMatch) {
      flushParagraph();
      if (list?.type !== "ul") {
        flushList();
        list = { type: "ul", items: [] };
      }
      list.items.push(bulletMatch[1]);
      return;
    }

    flushList();
    paragraph.push(line);
  });

  flushParagraph();
  flushList();

  if (!content.length) {
    return message.content;
  }

  return <div className={`kv-ai-rich-text kv-ai-rich-text-${message.role}`}>{content}</div>;
}

export default function AiAssistant() {
  const siteSettings = useSiteSettings();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const greetingMessage = {
    role: "model",
    content: siteSettings.aiAssistantGreeting || "Halo! Saya adalah asisten virtual ARYANOKOS. Ada yang bisa saya bantu?"
  };
  const visibleMessages = messages.length ? messages : [greetingMessage];

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMsg = input.trim();
    setInput("");

    const newMessages = [...visibleMessages, { role: "user", content: userMsg }];
    setMessages(newMessages);
    setIsLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newMessages })
      });

      if (!res.ok) throw new Error("Terjadi kesalahan jaringan.");

      const data = await res.json();
      if (data.error) throw new Error(data.error);

      setMessages((prev) => [...prev, { role: "model", content: data.reply }]);
    } catch (error) {
      console.error(error);
      setMessages((prev) => [
        ...prev,
        { role: "model", content: "Maaf, terjadi kesalahan saat menghubungi asisten AI." }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="kv-ai-assistant">

      {isOpen && (
        <div className="kv-ai-chat-window">
          <div className="kv-ai-header">
            <div className="kv-ai-header-title">
              <span className="kv-ai-header-badge">
                <RobotIcon className="kv-ai-icon" />
              </span>
              <div className="kv-ai-header-copy">
                <strong>{siteSettings.siteName || "Nokos"} AI Assistant</strong>
                <span>Gemini siap bantu</span>
              </div>
            </div>
            <button
              type="button"
              className="kv-ai-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Tutup AI Assistant"
            >
              <CloseIcon className="kv-ai-icon" />
            </button>
          </div>

          <div className="kv-ai-messages">
            {visibleMessages.map((msg, idx) => (
              <div key={idx} className={`kv-ai-msg kv-ai-msg-${msg.role}`}>
                {renderMessageContent(msg)}
              </div>
            ))}
            {isLoading && (
              <div className="kv-ai-typing">
                <span className="kv-ai-typing-dots" aria-hidden="true">
                  <span></span>
                  <span></span>
                  <span></span>
                </span>
                <span>Sedang mengetik...</span>
              </div>
            )}
          </div>

          <form className="kv-ai-input-area" onSubmit={handleSend}>
            <input
              type="text"
              className="kv-ai-input"
              placeholder="Tulis pesan..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
            />
            <button
              type="submit"
              className="kv-ai-send-btn"
              disabled={!input.trim() || isLoading}
              aria-label="Kirim pesan"
            >
              <SendIcon className="kv-ai-icon" />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        className="kv-ai-floating-btn"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Tanya AI Assistant"
      >
        {isOpen ? <CloseIcon className="kv-ai-icon-lg" /> : <ChatIcon className="kv-ai-icon-lg" />}
      </button>
    </div>
  );
}
