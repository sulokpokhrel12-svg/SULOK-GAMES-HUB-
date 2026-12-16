import { ChevronDown, ExternalLink, Mail, MessageCircle, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { WebsiteSettings } from '../shared/types.ts';

const FAQS = [
  {
    q: 'How long does it take to verify my eSewa payment?',
    a: 'Every eSewa screenshot and transaction reference is verified manually by an administrator to ensure complete accuracy. Most orders are verified and completed within 5 to 15 minutes during active hours.',
  },
  {
    q: 'What if I entered the wrong Player UID or forgot my Zone ID?',
    a: 'Contact our support channel immediately via WhatsApp or email with your unique Order ID before the status changes to Processing or Completed.',
  },
  {
    q: 'Why is my order marked Pending Verification?',
    a: 'No payment is ever auto-verified. Your order remains Pending until an admin reviews your eSewa Transaction Reference and screenshot against received funds.',
  },
];

export function SupportPage({ settings }: { settings: WebsiteSettings }) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-extrabold text-white">Support Center</h1>
        <p className="text-sm text-slate-400">
          Direct customer support channels, payment guidelines, and frequently asked questions.
        </p>
      </div>

      {/* Contact Channels */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <a
          href={`mailto:${settings.contactEmail}`}
          className="rounded-2xl border border-slate-800 bg-[#0d1326] hover:border-sky-500/60 p-5 space-y-2 transition-colors"
        >
          <Mail className="w-5 h-5 text-sky-400" />
          <p className="text-sm font-semibold text-white">Email Support</p>
          <p className="text-xs text-slate-400 break-all">{settings.contactEmail}</p>
        </a>

        <a
          href={settings.whatsappUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl border border-slate-800 bg-[#0d1326] hover:border-emerald-500/60 p-5 space-y-2 transition-colors"
        >
          <div className="flex items-center justify-between">
            <MessageCircle className="w-5 h-5 text-emerald-400" />
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <p className="text-sm font-semibold text-white">WhatsApp Support</p>
          <p className="text-xs text-slate-400">
            {settings.whatsappNumber || 'Fast order help & inquiries'}
          </p>
        </a>

        <a
          href={settings.facebookUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl border border-slate-800 bg-[#0d1326] hover:border-blue-500/60 p-5 space-y-2 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-sm font-bold text-blue-400">FB</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <p className="text-sm font-semibold text-white">Facebook Page</p>
          <p className="text-xs text-slate-400">Updates &amp; announcements</p>
        </a>

        <a
          href={settings.tiktokUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl border border-slate-800 bg-[#0d1326] hover:border-violet-500/60 p-5 space-y-2 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-sm font-bold text-violet-400">TT</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <p className="text-sm font-semibold text-white">TikTok</p>
          <p className="text-xs text-slate-400">Community clips &amp; promos</p>
        </a>
      </div>

      {/* Payment & Support Information */}
      <div className="rounded-2xl border border-slate-800 bg-[#0d1326] p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
          <ShieldCheck className="w-5 h-5" />
          <span>Payment &amp; Order Instructions</span>
        </div>
        <p className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
          {settings.paymentInstructions}
        </p>
        {settings.supportInfo && (
          <div className="pt-3 border-t border-slate-800 text-xs text-slate-400 whitespace-pre-line leading-relaxed">
            {settings.supportInfo}
          </div>
        )}
      </div>

      {/* FAQs */}
      <div className="space-y-3">
        <h2 className="font-display text-xl font-bold text-white">Frequently Asked Questions</h2>
        <div className="space-y-2.5">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl border border-slate-800 bg-[#0d1326] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-white hover:bg-slate-900/40 transition-colors"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-slate-300 leading-relaxed border-t border-slate-800/60 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
