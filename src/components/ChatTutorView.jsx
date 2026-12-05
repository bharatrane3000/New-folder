import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, MessageSquareQuote, Send, Sparkles, User } from 'lucide-react';

function renderInlineSegments(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded px-1 py-0.5 text-[11px] font-mono"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function SafeTutorMessage({ content }) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let listItems = [];

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'list', items: listItems });
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
    } else {
      flushList();
      blocks.push({ type: 'p', text: line });
    }
  }
  flushList();

  return (
    <div className="space-y-2 text-xs sm:text-sm leading-relaxed">
      {blocks.map((block, bIdx) =>
        block.type === 'list' ? (
          <ul key={bIdx} className="list-disc pl-5 space-y-1">
            {block.items.map((item, iIdx) => (
              <li key={iIdx}>{renderInlineSegments(item)}</li>
            ))}
          </ul>
        ) : (
          <p key={bIdx}>{renderInlineSegments(block.text)}</p>
        )
      )}
    </div>
  );
}

export default function ChatTutorView({
  material,
  notes,
  messages,
  isSending,
  onSendQuestion,
  onCiteSource,
}) {
  const [input, setInput] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const starterChips = [
    'Summarize the key points from this material',
    notes?.keyTerms?.[0]
      ? `Explain ${notes.keyTerms[0].term} in simple terms`
      : 'Explain the main concept simply',
    'What are high-yield exam questions from this source?',
  ];

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim() || isSending) return;
    onSendQuestion(input.trim());
    setInput('');
  };

  const latestFollowUps =
    [...messages].reverse().find((m) => m.role === 'assistant' && m.followUpSuggestions?.length)
      ?.followUpSuggestions || [];

  return (
    <div
      className="rounded-2xl border flex flex-col h-[620px]"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-color)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-3 border-b"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl"
            style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
          >
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Grounded AI Study Tutor
            </h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Answers strictly from &ldquo;{material?.title}&rdquo; with clickable source citations
            </p>
          </div>
        </div>
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-4">
            <div
              className="h-12 w-12 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--bg-accent-soft)', color: 'var(--accent)' }}
            >
              <MessageSquareQuote className="h-6 w-6" />
            </div>
            <div className="max-w-md space-y-1">
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Ask anything about this study source
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Click citation badges on any response to jump directly to that segment in the Source Inspector. Off-topic questions outside the source are safely declined.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 max-w-lg">
              {starterChips.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSendQuestion(chip)}
                  className="rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90 cursor-pointer"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={idx}
                className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div
                    className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-1"
                    style={{ backgroundColor: 'var(--secondary-soft)', color: 'var(--secondary)' }}
                  >
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 space-y-2 ${
                    isUser ? 'rounded-tr-sm' : 'rounded-tl-sm border'
                  }`}
                  style={
                    isUser
                      ? {
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }
                      : {
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }
                  }
                >
                  {isUser ? (
                    <p className="text-xs sm:text-sm whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <SafeTutorMessage content={msg.content} />
                  )}

                  {!isUser && msg.citations?.length > 0 && (
                    <div className="pt-2 border-t flex flex-wrap items-center gap-1.5" style={{ borderColor: 'var(--border-color)' }}>
                      <span className="text-[10px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
                        Sources:
                      </span>
                      {msg.citations.map((cit, cIdx) => (
                        <button
                          key={cIdx}
                          type="button"
                          onClick={() => onCiteSource?.(cit.label)}
                          className="rounded-md px-2 py-0.5 text-[11px] font-mono font-semibold hover:opacity-80 cursor-pointer"
                          style={{
                            backgroundColor: 'var(--secondary-soft)',
                            color: 'var(--secondary)',
                          }}
                          title={cit.snippet}
                        >
                          {cit.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {isUser && (
                  <div
                    className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-1"
                    style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                  >
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />
            <span>Searching source material &amp; drafting cited answer...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Follow-up Suggestions */}
      {latestFollowUps.length > 0 && !isSending && (
        <div
          className="px-4 py-2 border-t flex flex-wrap items-center gap-1.5"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-elevated)' }}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          {latestFollowUps.map((sug, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onSendQuestion(sug)}
              className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:opacity-90 cursor-pointer"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-secondary)',
              }}
            >
              {sug}
            </button>
          ))}
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t flex items-center gap-2"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question grounded in your loaded study source..."
          className="flex-1 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm outline-none"
          style={{
            borderColor: 'var(--border-color)',
            backgroundColor: 'var(--bg-elevated)',
            color: 'var(--text-primary)',
          }}
        />
        <button
          type="submit"
          disabled={!input.trim() || isSending}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition-opacity disabled:opacity-50 cursor-pointer"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
        >
          <Send className="h-4 w-4" />
          Send
        </button>
      </form>
    </div>
  );
}
