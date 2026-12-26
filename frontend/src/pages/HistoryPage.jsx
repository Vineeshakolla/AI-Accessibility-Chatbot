import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Trash2, ExternalLink, ImageIcon, FileText, MessageSquare } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAudioNavigation } from '../context/AudioNavigationContext';
import { api } from '../services/api';
import { AlertBanner } from '../components/AlertBanner';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

export function HistoryPage() {
  const navigate = useNavigate();
  const { setReopenPayload } = useAccessibility();
  const { registerPageHandlers, registerPageMetadata } = useAudioNavigation();
  const [history, setHistory] = useState({ conversations: [], analyzed_images: [], documents: [] });
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getHistory();
      setHistory(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleDelete = async (id) => {
    try {
      await api.deleteHistory(id);
      await loadHistory();
    } catch (err) {
      setError(err.message);
    }
  };

  const q = query.toLowerCase().trim();
  const filteredImages = history.analyzed_images.filter(
    (img) =>
      !q ||
      (img.filename || '').toLowerCase().includes(q) ||
      (img.ai_description || '').toLowerCase().includes(q)
  );
  const filteredDocs = history.documents.filter(
    (doc) =>
      !q ||
      (doc.filename || '').toLowerCase().includes(q) ||
      (doc.extracted_text || '').toLowerCase().includes(q)
  );
  const filteredConvs = history.conversations.filter(
    (conv) => !q || (conv.title || '').toLowerCase().includes(q)
  );

  useEffect(() => {
    return registerPageHandlers('/history', {
      delete_history: async () => {
        const firstConv = filteredConvs[0];
        if (!firstConv) return 'No conversation history item found to delete.';
        await handleDelete(firstConv.conversation_id);
        return `Deleted conversation ${firstConv.title || 'item'}.`;
      },
    });
  });

  useEffect(() => {
    return registerPageMetadata('/history', {
      pageName: 'Conversation & Analysis History',
      purpose: 'Search, reopen, or delete previously analyzed images, documents, and conversations.',
      stateSummary: loading
        ? 'Loading history.'
        : `${filteredImages.length} images, ${filteredDocs.length} documents, and ${filteredConvs.length} conversations found.`,
      errorText: error,
      availableActions: ['Read the page', 'Reopen item', 'Delete history'],
      suggestedCommand: 'Say Read the page or Search.',
    });
  }, [registerPageMetadata, loading, filteredImages.length, filteredDocs.length, filteredConvs.length, error]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2347]">Conversation & Analysis History</h1>
        <p className="vm-muted text-slate-600 mt-1">
          Search, reopen, or delete your previously analyzed images, documents, and conversations.
        </p>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <label htmlFor="history-search" className="sr-only">
          Search history
        </label>
        <input
          id="history-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search images, documents, or conversations..."
          className="vm-input w-full rounded-xl border border-slate-300 bg-white pl-11 pr-4 py-3 text-sm min-h-[44px]"
        />
      </div>

      {error && <AlertBanner type="error" message={error} />}
      {loading && <LoadingSkeleton lines={5} />}

      {!loading && (
        <div className="space-y-8">
          {/* Analyzed Images */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-teal-600" aria-hidden="true" />
              <span>Analyzed Images ({filteredImages.length})</span>
            </h2>
            {filteredImages.length === 0 ? (
              <p className="vm-muted text-sm text-slate-500">No analyzed images found.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredImages.map((img) => (
                  <article
                    key={img.image_id}
                    className="vm-card bg-white rounded-2xl p-4 border border-slate-200 flex gap-4 items-start"
                  >
                    {img.image_reference && (
                      <img
                        src={img.image_reference}
                        alt={img.filename}
                        className="w-20 h-20 rounded-xl object-cover shrink-0 bg-slate-100"
                      />
                    )}
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="font-bold truncate">{img.filename}</p>
                      <p className="vm-muted text-xs text-slate-600 line-clamp-2">
                        {img.ai_description}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReopenPayload({ type: 'image', data: img });
                            navigate('/vision');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold min-h-[36px]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reopen</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(img.image_id)}
                          aria-label={`Delete ${img.filename}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-100 text-rose-700 text-xs font-semibold min-h-[36px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Documents */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#0F2347]" aria-hidden="true" />
              <span>Documents ({filteredDocs.length})</span>
            </h2>
            {filteredDocs.length === 0 ? (
              <p className="vm-muted text-sm text-slate-500">No documents found.</p>
            ) : (
              <div className="space-y-3">
                {filteredDocs.map((doc) => (
                  <article
                    key={doc.document_id}
                    className="vm-card bg-white rounded-2xl p-4 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold truncate">{doc.filename}</p>
                      <p className="vm-muted text-xs text-slate-600 line-clamp-1">
                        {doc.extracted_text}
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setReopenPayload({ type: 'document', data: doc });
                          navigate('/reader');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold min-h-[40px]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reopen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc.document_id)}
                        aria-label={`Delete ${doc.filename}`}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-100 text-rose-700 text-xs font-semibold min-h-[40px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Conversations */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-teal-600" aria-hidden="true" />
              <span>Conversations ({filteredConvs.length})</span>
            </h2>
            {filteredConvs.length === 0 ? (
              <p className="vm-muted text-sm text-slate-500">No conversations yet.</p>
            ) : (
              <div className="space-y-3">
                {filteredConvs.map((conv) => (
                  <article
                    key={conv.conversation_id}
                    className="vm-card bg-white rounded-2xl p-4 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold truncate">{conv.title}</p>
                      <p className="vm-muted text-xs text-slate-600">
                        {conv.messages?.length || 0} messages
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(conv.conversation_id)}
                      aria-label={`Delete conversation ${conv.title}`}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-100 text-rose-700 text-xs font-semibold min-h-[40px] self-start sm:self-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
