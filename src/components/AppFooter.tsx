import React, { useEffect, useState } from 'react';
import {
  HelpCircle,
  Mail,
  MessageCircle,
  ShieldCheck,
  X,
} from 'lucide-react';

type FooterModalTopic = 'help' | 'privacy' | 'contact' | null;

const SocialIconsBar: React.FC<{ mobile?: boolean }> = ({ mobile = false }) => {
  const btnCls = mobile
    ? 'w-9 h-9 rounded-full border border-slate-300/85 dark:border-slate-700 bg-transparent text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white active:scale-95 transition-all flex items-center justify-center'
    : 'w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/80 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 transition-all flex items-center justify-center';

  return (
    <div className="flex items-center gap-2 shrink-0">
      <a
        href="https://www.facebook.com/OuLuon"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Facebook OU Luon"
        title="Facebook"
        className={btnCls}
      >
        <svg
          className="w-4 h-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      </a>

      <a
        href="https://www.youtube.com/@shorts_tech_IT"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="YouTube @shorts_tech_IT"
        title="YouTube"
        className={btnCls}
      >
        <svg
          className="w-4 h-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
          <path d="M10.2 9.4 15.2 12l-5 2.6V9.4z" fill="currentColor" stroke="none" />
        </svg>
      </a>

      <a
        href="https://t.me/OuLuon"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Telegram OU Luon"
        title="Telegram"
        className={btnCls}
      >
        <svg
          className="w-4 h-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21.2 4.4 2.8 11.6c-.7.3-.7 1.3.1 1.5l4.6 1.4 1.8 5.2c.2.7 1.1.9 1.6.4l2.7-2.6 4.7 3.4c.6.4 1.5.1 1.6-.7l2.5-14.6c.1-.8-.6-1.5-1.2-1.2Z" />
          <path d="m7.5 14.5 9.8-6.4" />
        </svg>
      </a>
    </div>
  );
};

export const AppFooter: React.FC = () => {
  const [activeTopic, setActiveTopic] = useState<FooterModalTopic>(null);

  useEffect(() => {
    if (!activeTopic) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTopic(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTopic]);

  const modalTitle =
    activeTopic === 'help'
      ? 'ជំនួយការប្រើប្រាស់ School Digital'
      : activeTopic === 'privacy'
      ? 'គោលការណ៍ឯកជនភាព'
      : 'ទាក់ទងយើង';

  return (
    <>
      <footer className="mt-auto w-full">
        {/* Desktop Footer: Full-width bottom strip with top divider */}
        <div className="hidden lg:block w-full bg-white/95 dark:bg-slate-900/95 border-t border-slate-200/80 dark:border-slate-800">
          <div className="w-full max-w-[1400px] mx-auto px-8 xl:px-12 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center flex-wrap gap-3 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400">
              <span className="font-mono-num">© 2026</span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                |
              </span>
              <span>OU Luon</span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                |
              </span>
              <span>School Digital</span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                |
              </span>
              <span className="font-mono-num">Version 1.0</span>
            </div>

            <div className="flex items-center gap-6 shrink-0">
              <div className="flex items-center gap-5 text-xs sm:text-[13px] font-semibold text-blue-600 dark:text-blue-400">
                <button
                  type="button"
                  onClick={() => setActiveTopic('help')}
                  className="hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors cursor-pointer"
                >
                  ជំនួយ
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTopic('privacy')}
                  className="hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors cursor-pointer"
                >
                  ឯកជនភាព
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTopic('contact')}
                  className="hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors cursor-pointer"
                >
                  ទាក់ទងយើង
                </button>
              </div>

              <SocialIconsBar />
            </div>
          </div>
        </div>

        {/* Mobile Footer: Flat layout (no card) with inward horizontal inset */}
        <div className="lg:hidden w-full max-w-xl mx-auto px-7 sm:px-10 pt-5 pb-2">
          <div className="flex items-center justify-between gap-3 pb-3.5">
            <div className="min-w-0">
              <div className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug truncate">
                School Digital
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num truncate">
                v1.0 · © 2026 · OU Luon
              </div>
            </div>

            <SocialIconsBar mobile />
          </div>

          <div className="border-t border-slate-200/90 dark:border-slate-800 pt-3 flex items-center justify-center gap-8 sm:gap-10 text-xs sm:text-[13px] font-semibold text-blue-600 dark:text-blue-400">
            <button
              type="button"
              onClick={() => setActiveTopic('help')}
              className="hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors cursor-pointer py-0.5"
            >
              ជំនួយ
            </button>
            <button
              type="button"
              onClick={() => setActiveTopic('privacy')}
              className="hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors cursor-pointer py-0.5"
            >
              ឯកជនភាព
            </button>
            <button
              type="button"
              onClick={() => setActiveTopic('contact')}
              className="hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors cursor-pointer py-0.5"
            >
              ទាក់ទងយើង
            </button>
          </div>
        </div>
      </footer>

      {/* Footer Info Modal (Help / Privacy / Contact) */}
      {activeTopic && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-topic-title"
          onClick={() => setActiveTopic(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  {activeTopic === 'help' ? (
                    <HelpCircle className="w-4.5 h-4.5" />
                  ) : activeTopic === 'privacy' ? (
                    <ShieldCheck className="w-4.5 h-4.5" />
                  ) : (
                    <MessageCircle className="w-4.5 h-4.5" />
                  )}
                </span>
                <h3
                  id="footer-topic-title"
                  className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate"
                >
                  {modalTitle}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setActiveTopic(null)}
                aria-label="បិទ"
                className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="p-5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-3 leading-relaxed">
              {activeTopic === 'help' && (
                <>
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">
                      ១. កត់ត្រាវត្តមានប្រចាំថ្ងៃ៖
                    </strong>{' '}
                    ជ្រើសរើសកាលបរិច្ឆេទ ហើយចុច មករៀន យឺត ច្បាប់ ឬ អត់ច្បាប់ សម្រាប់សិស្សម្នាក់ៗ ឬប្រើប៊ូតុងកំណត់មករៀនទាំងអស់។
                  </p>
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">
                      ២. ស្រង់ពិន្ទុប្រចាំខែ និងឆមាស៖
                    </strong>{' '}
                    ជ្រើសរើសប្រភេទប្រឡង បញ្ចូលពិន្ទុតាមមុខវិជ្ជា ឬតាមសិស្ស ហើយប្រព័ន្ធនឹងគណនាមធ្យមភាគ និងចំណាត់ថ្នាក់ដោយស្វ័យប្រវត្តិ។
                  </p>
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">
                      ៣. រក្សាទុក និងទាញយករបាយការណ៍៖
                    </strong>{' '}
                    ទិន្នន័យរក្សាទុកស្វ័យប្រវត្តិលើ Cloud និងអាចទាញយកជា Excel, PDF ឬផ្ញើចូល Google Sheets បាន។
                  </p>
                </>
              )}

              {activeTopic === 'privacy' && (
                <>
                  <p>
                    ទិន្នន័យបញ្ជីសិស្ស វត្តមាន និងពិន្ទុទាំងអស់ត្រូវបានរក្សាទុកដោយសុវត្ថិភាពលើ Cloud ផ្ទាល់ខ្លួនរបស់គណនីគ្រូ និងសាលារៀននីមួយៗ។
                  </p>
                  <p>
                    ព័ត៌មានផ្ទាល់ខ្លួនរបស់លោកគ្រូ អ្នកគ្រូ និងសិស្ស ត្រូវបានប្រើប្រាស់សម្រាប់តែការគ្រប់គ្រងថ្នាក់រៀន និងការងាររដ្ឋបាលសាលាប៉ុណ្ណោះ ដោយមិនចែករំលែកទៅភាគីទីបីឡើយ។
                  </p>
                </>
              )}

              {activeTopic === 'contact' && (
                <div className="space-y-2.5">
                  <p>
                    ប្រសិនបើមានបញ្ហាបច្ចេកទេស ឬសំណូមពរសម្រាប់ការអភិវឌ្ឍបន្ថែម សូមទាក់ទងមកកាន់អ្នកអភិវឌ្ឍន៍ (OU Luon)៖
                  </p>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-3.5 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                      <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <a
                        href="mailto:ouluon87@gmail.com"
                        className="font-mono-num font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        ouluon87@gmail.com
                      </a>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href="https://t.me/OuLuon"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 transition-colors"
                      >
                        Telegram
                      </a>
                      <a
                        href="https://www.facebook.com/OuLuon"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 transition-colors"
                      >
                        Facebook
                      </a>
                      <a
                        href="https://www.youtube.com/@shorts_tech_IT"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 transition-colors"
                      >
                        YouTube
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveTopic(null)}
                className="min-h-[38px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
              >
                បិទ
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
