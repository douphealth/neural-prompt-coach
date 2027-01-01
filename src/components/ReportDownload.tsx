import { Download, FileText } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { downloadText } from '@/lib/download';
import { reportFileName, reportHtml, type ReportScan } from '@/lib/report';

/** Takes the place of the emailed report: the same audit as a file, made in the browser. */
export default function ReportDownload({ prompt, result }: { prompt: string; result: ReportScan }) {
  const save = () => {
    const name = reportFileName(result);
    downloadText(name, reportHtml(prompt, result), 'text/html');
    toast({ title: 'Report saved', description: `${name} is in your downloads. Open it in any browser; print it there to get a PDF.` });
  };

  return (
    <div className="glass-card rounded-2xl p-6 shadow-xl relative overflow-hidden">
      <div className="absolute top-0 right-0 w-[150px] h-[150px] rounded-full bg-primary/5 blur-2xl pointer-events-none" />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-md">
          <h3 className="font-display font-bold text-foreground text-base flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" aria-hidden />
            Download My Detailed Prompt Audit
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            One file with your score, the points per area, the notes and the suggested rewrite. It is made in your browser: no email
            address, and nothing is sent.
          </p>
        </div>

        <button
          type="button"
          onClick={save}
          className="bg-primary text-primary-foreground font-display font-bold text-xs px-5 py-3 rounded-xl flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity shrink-0 shadow-md shadow-primary/10"
        >
          <Download className="w-3.5 h-3.5" aria-hidden />
          Get Audit Report
        </button>
      </div>
    </div>
  );
}
