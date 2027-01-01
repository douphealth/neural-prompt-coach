import { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { History, Trash2, X, ChevronRight, Copy, Check, Download, Upload } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { dayStamp, downloadText } from '@/lib/download';
import { HISTORY_KEY, HISTORY_LIMIT, exportHistory, importHistory, loadHistory, removeFromHistory, type HistoryItem } from '@/lib/history';

interface HistorySidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectHistory: (item: HistoryItem) => void;
  triggerRefresh: number;
}

export default function HistorySidebar({
  isOpen,
  onClose,
  onSelectHistory,
  triggerRefresh,
}: HistorySidebarProps) {
  const [historyList, setHistoryList] = useState<HistoryItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHistoryList(loadHistory());
  }, [isOpen, triggerRefresh]);

  // Escape closes the drawer (keyboard and screen-reader users)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleClearAll = () => {
    if (confirm('Are you sure you want to clear your entire analysis history?')) {
      localStorage.removeItem(HISTORY_KEY);
      setHistoryList([]);
      toast({
        title: 'History Cleared',
        description: 'All past prompt scan archives have been erased.'
      });
    }
  };

  const handleExport = () => {
    const name = `PromptGrade-history-${dayStamp()}.json`;
    downloadText(name, exportHistory(), 'application/json');
    toast({ title: 'History saved', description: `${name} is in your downloads. Load it here on another device.` });
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 20_000_000) throw new Error('This file is too big for a PromptGrade history.');
      const { added } = importHistory(await file.text());
      setHistoryList(loadHistory());
      toast({
        title: added ? `${added} ${added === 1 ? 'scan' : 'scans'} added` : 'Nothing new in this file',
        description: `This browser keeps your newest ${HISTORY_LIMIT} scans.`,
      });
    } catch (error) {
      toast({
        title: 'History not loaded',
        description: error instanceof Error ? error.message : 'The file could not be read.',
        variant: 'destructive',
      });
    } finally {
      input.value = ''; // so that the same file can be chosen again
    }
  };

  const handleDeleteItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = historyList.filter(item => item.id !== id);
    removeFromHistory(id);
    setHistoryList(updated);
    toast({
      title: 'Item Deleted',
      description: 'The selected prompt log was removed.'
    });
  };

  const handleCopyPrompt = (text: string, id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast({
      title: 'Copied Prompt',
      description: 'Original prompt text copied successfully.'
    });
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-primary border-primary/20 bg-primary/5';
    if (score >= 60) return 'text-warning border-warning/20 bg-warning/5';
    return 'text-destructive border-destructive/20 bg-destructive/5';
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop blur overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black z-[100] backdrop-blur-[2px]"
          />

          {/* Slide-out Sidebar Drawer */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 220 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pg-history-title"
            className="fixed right-0 top-0 bottom-0 w-full sm:w-[400px] bg-card border-l border-border z-[101] shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="p-4 border-b border-border flex items-center justify-between bg-secondary/30">
              <div className="flex items-center gap-2">
                <History className="w-4.5 h-4.5 text-primary" />
                <h3 id="pg-history-title" className="font-display font-bold text-foreground text-sm">Scan Archives</h3>
                <span className="text-[10px] font-mono bg-secondary px-1.5 py-0.5 rounded text-muted-foreground">
                  {historyList.length} total
                </span>
              </div>

              <div className="flex items-center gap-1">
                <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleImport} className="hidden" aria-label="History file" />
                <button
                  onClick={() => fileRef.current?.click()}
                  className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-all"
                  title="Load history from a file"
                  aria-label="Load history from a file"
                >
                  <Upload className="w-4 h-4" />
                </button>
                {historyList.length > 0 && (
                  <button
                    onClick={handleExport}
                    className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-all"
                    title="Save history to a file"
                    aria-label="Save history to a file"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                )}
                {historyList.length > 0 && (
                  <button
                    onClick={handleClearAll}
                    className="p-2 text-muted-foreground hover:text-destructive hover:bg-secondary rounded-lg transition-all"
                    title="Clear All History"
                    aria-label="Clear all history"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={onClose}
                  autoFocus
                  aria-label="Close history"
                  className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* List Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              {historyList.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    onSelectHistory(item);
                    onClose();
                  }}
                  className="group bg-secondary/40 border border-border/80 hover:border-primary/30 hover:bg-secondary/70 p-3.5 rounded-xl transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className={`w-8 h-8 rounded-lg font-mono font-bold text-xs flex items-center justify-center border ${getScoreColor(item.result.overallScore)}`}>
                        {item.result.overallScore}
                      </span>
                      <div>
                        <h4 className="font-display font-semibold text-xs text-foreground group-hover:text-primary transition-colors line-clamp-1 max-w-[190px]">
                          {item.prompt.trim() || 'Untitled Prompt'}
                        </h4>
                        <span className="text-[9px] text-muted-foreground font-mono">
                          {new Date(item.timestamp).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 transition-opacity [@media(hover:hover)]:opacity-0 group-hover:!opacity-100 focus-within:!opacity-100">
                      <button
                        onClick={(e) => handleCopyPrompt(item.prompt, item.id, e)}
                        className="p-1.5 text-muted-foreground hover:text-primary hover:bg-secondary rounded"
                        title="Copy Prompt"
                      >
                        {copiedId === item.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={(e) => handleDeleteItem(item.id, e)}
                        className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-secondary rounded"
                        title="Delete log"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-muted-foreground/80 mt-2 line-clamp-2 leading-normal italic font-sans pl-1 border-l border-border/40">
                    "{item.prompt}"
                  </p>

                  <div className="flex justify-between items-center text-[9px] font-mono text-muted-foreground/50 border-t border-border/20 pt-2 mt-2">
                    <span>{item.prompt.split(/\s+/).filter(Boolean).length} words</span>
                    <span className="flex items-center text-primary group-hover:translate-x-0.5 transition-transform">
                      Restore <ChevronRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              ))}

              {historyList.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center py-20 space-y-3">
                  <History className="w-8 h-8 text-muted-foreground/30 animate-pulse" />
                  <h4 className="font-display font-bold text-foreground text-sm">No Scans Recorded</h4>
                  <p className="text-xs text-muted-foreground max-w-[200px] leading-relaxed">
                    Paste a prompt in the Scanner tab and press "Scan Prompt". Each scored prompt is kept here.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
