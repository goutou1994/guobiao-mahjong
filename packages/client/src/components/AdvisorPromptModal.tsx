import React, { useMemo, useState } from 'react';
import { Bot, Check, Copy, X } from 'lucide-react';
import { generateAdvisorPrompt } from '@mahjong/shared';
import { useGameStore } from '../store/gameStore';

export const AdvisorPromptModal: React.FC = () => {
  const show = useGameStore((s) => s.showPromptModal);
  const setShow = useGameStore((s) => s.setShowPromptModal);
  const gameState = useGameStore((s) => s.gameState);
  const showToast = useGameStore((s) => s.showToast);

  const [copied, setCopied] = useState(false);
  const enabled = gameState?.config.enableAdvisorPrompt ?? true;
  const isPlaying = Boolean(gameState && gameState.phase !== 'lobby');

  const promptText = useMemo(() => {
    if (!show || !enabled || !isPlaying || !gameState) return '';
    return generateAdvisorPrompt(gameState);
  }, [show, enabled, isPlaying, gameState]);

  if (!show || !enabled || !isPlaying) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      showToast('已复制 AI 军师提示词，可直接粘贴到 ChatGPT / Claude / Gemini / DeepSeek！');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('剪贴板写入失败，请手动全选下方文本框复制');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-[#040a18]/72 backdrop-blur-sm">
      <div className="w-full max-w-3xl max-h-[90dvh] rounded-2xl ms-panel flex flex-col overflow-hidden">
        <div className="px-4 py-3 sm:px-5 sm:py-4 ms-header flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Bot className="w-5 h-5 text-[#f2cb74]" />
            <div>
              <h2
                className="text-lg font-black ms-title-gold tracking-wide"
                style={{ fontFamily: '"KaiTi", "STKaiti", serif' }}
              >
                AI 军师提示词预览
              </h2>
              <p className="text-[11px] text-[#9cb7de]">
                已按中文无歧义牌面、8 番起和（花牌不计入起和）规则与完整四家牌河格式化，支持任意大模型
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg ms-btn-gold font-extrabold text-xs"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? '已复制' : '一键复制'}</span>
            </button>
            <button
              onClick={() => setShow(false)}
              className="p-2 rounded-lg text-[#9cb7de] hover:text-[#fff4d4] hover:bg-[#193366]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 p-3.5 sm:p-5 overflow-hidden flex flex-col">
          <textarea
            readOnly
            value={promptText}
            className="w-full flex-1 min-h-[200px] sm:min-h-[360px] p-3 sm:p-4 rounded-xl bg-[#061024] border border-[#d4a955]/35 text-xs text-[#e8effa] font-mono leading-relaxed resize-none focus:outline-none focus:border-[#f2cb74]"
          />
        </div>
      </div>
    </div>
  );
};
