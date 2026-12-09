import { Link } from 'react-router-dom';
import { TermsContent } from './TermsContent';

export function TermsPage() {
  return (
    <div className="max-w-3xl space-y-8">
      <TermsContent />

      <div>
        <Link
          to="/catalog"
          className="inline-flex px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F3EE] hover:border-[#D4A853] hover:text-[#D4A853] transition-colors"
        >
          Вернуться в каталог
        </Link>
      </div>
    </div>
  );
}
