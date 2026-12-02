import React, { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import useAuthStore from '../store/authStore';
import { CLASS_LEVELS } from './AdminUsersPage';
import { jsPDF } from 'jspdf';
import { formatIST } from '../utils/formatTime';

const CATEGORIES = ['Alphabet', 'Grammar', 'Vocabulary', 'Sentences', 'Conversation', 'Culture'];
const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];
const CONTENT_TYPES = [
  { value: 'book', label: 'Book' },
  { value: 'workbook', label: 'Workbook' },
  { value: 'worksheet', label: 'Worksheet' },
  { value: 'question_paper', label: 'Question Paper' },
  { value: 'teaching_guide', label: 'Teaching Guide (hidden from students)' },
];
const CONTENT_TYPE_LABEL = Object.fromEntries(CONTENT_TYPES.map(c => [c.value, c.label]));
const CLASS_LABEL = Object.fromEntries(CLASS_LEVELS.map(c => [c.value, c.label]));
// Content types a student fills in and hands back — books and teaching
// guides are read-only, so "Submit" only makes sense for these.
const SUBMITTABLE_TYPES = ['workbook', 'worksheet', 'question_paper'];

function ContentCard({ item, onDelete, onShare, onOpenTeacherShare, onOpenAssign, onOpenSetMeta, onOpenSubmit, onOpenSubmissions }) {
  const { user } = useAuthStore();
  const canEdit = user.role === 'admin' || (user.role === 'teacher' && item.uploadedBy?.id === user.id);
  const needsMeta = !item.classLevel || !item.contentType;
  const isTeacherOrAdmin = user.role === 'admin' || user.role === 'teacher';
  const isSubmittable = SUBMITTABLE_TYPES.includes(item.contentType);

  return (
    <div className="card hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`badge-${item.difficulty}`}>{item.difficulty}</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{item.category}</span>
            {item.classLevel && <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">{CLASS_LABEL[item.classLevel] || item.classLevel}</span>}
            {item.contentType && <span className="text-xs px-2 py-0.5 rounded-full bg-teal-100 text-teal-700">{CONTENT_TYPE_LABEL[item.contentType] || item.contentType}</span>}
            {item.isShared && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">Shared</span>}
            {needsMeta && canEdit && (
              <button onClick={() => onOpenSetMeta(item)} className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 transition-colors">
                ⚠️ Set Class/Type
              </button>
            )}
            {item.status === 'processing' && <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 animate-pulse">Converting…</span>}
          </div>
          <h3 className="font-semibold text-gray-900 text-sm truncate">{item.title}</h3>
          <p className="text-xs text-gray-400 mt-0.5">
            {item.pageCount ? `${item.pageCount} pages` : ''} · {item.uploadedBy?.fullName}
          </p>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {item.status === 'ready' && (
            <Link to={`/content/${item.id}/view`} className="btn-primary text-xs py-1.5 px-3">
              <span className="font-tamil">காண்</span> / View
            </Link>
          )}
          {item.status === 'ready' && user.role === 'student' && item.contentType === 'question_paper' && (
            <button
              onClick={async () => {
                try {
                  const { data } = await api.get(`/content/${item.id}/download`);
                  window.location.href = data.signedUrl;
                } catch (err) { alert(err.response?.data?.error?.message || 'Download failed.'); }
              }}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              ⬇️ Download
            </button>
          )}
          {item.status === 'ready' && user.role === 'student' && isSubmittable && (
            <button onClick={() => onOpenSubmit(item)} className="btn-secondary text-xs py-1.5 px-3">
              📤 Submit
            </button>
          )}
          {isTeacherOrAdmin && isSubmittable && (
            <button
              onClick={() => onOpenSubmissions(item)}
              title="View student submissions"
              className="p-1.5 rounded-md text-gray-400 hover:text-blue-700 hover:bg-blue-50 transition-colors"
            >
              📥
            </button>
          )}
          {user.role === 'teacher' && (
            <button
              onClick={() => onOpenAssign(item)}
              title="Assign to Students"
              className="p-1.5 rounded-md text-gray-400 hover:text-green-700 hover:bg-green-50 transition-colors"
            >
              🎓
            </button>
          )}
          {user.role === 'admin' && (
            <button
              onClick={() => onOpenTeacherShare(item)}
              title="Share with specific teachers"
              className="p-1.5 rounded-md text-gray-400 hover:text-indigo-700 hover:bg-indigo-50 transition-colors"
            >
              👥
            </button>
          )}
          {canEdit && (
            <>
              {user.role === 'admin' || item.uploadedBy?.id === user.id ? (
                <button
                  onClick={() => onShare(item)}
                  title={item.isShared ? 'Make Private (currently shared with all teachers)' : 'Share with all teachers'}
                  className="p-1.5 rounded-md text-gray-400 hover:text-primary-700 hover:bg-primary-50 transition-colors"
                >
                  {item.isShared ? '🔒' : '🔗'}
                </button>
              ) : null}
              <button
                onClick={() => onDelete(item.id)}
                className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
              >
                🗑
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── ADMIN: SHARE WITH SPECIFIC TEACHERS ────────────────────────────────────────
function TeacherShareModal({ item, onClose }) {
  const [teachers, setTeachers] = useState([]);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get('/users?role=teacher'),
      api.get(`/content/${item.id}/shares`)
    ]).then(([teachersRes, sharesRes]) => {
      setTeachers(teachersRes.data.users);
      setSelected(sharesRes.data.teacherIds);
    }).catch(() => setError('Failed to load sharing info.'))
      .finally(() => setLoading(false));
  }, [item.id]);

  const toggle = teacherId => {
    setSelected(s => s.includes(teacherId) ? s.filter(id => id !== teacherId) : [...s, teacherId]);
  };

  const handleSave = async () => {
    setSaving(true); setError('');
    try {
      await api.put(`/content/${item.id}/shares`, { teacherIds: selected });
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update sharing.');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Share "{item.title}" with Teachers</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <div className="p-5 flex-1 overflow-y-auto">
          {error && <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
          <p className="text-xs text-gray-500 mb-3">
            Select teachers who should be able to see and assign this content, in addition to any teacher who already sees it via "Share with all teachers."
          </p>
          {loading ? (
            <div className="text-center py-8 text-gray-400">Loading...</div>
          ) : teachers.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm">No teachers found.</div>
          ) : (
            <div className="space-y-2">
              {teachers.map(t => (
                <label key={t.id} className="flex items-center gap-2 cursor-pointer p-2 rounded hover:bg-gray-50">
                  <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggle(t.id)} className="rounded text-primary-700" />
                  <span className="text-sm text-gray-800">{t.fullName}</span>
                  <span className="text-xs text-gray-400">({t.email})</span>
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="flex gap-3 p-5 border-t border-gray-100">
          <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button onClick={handleSave} disabled={saving || loading} className="btn-primary flex-1">
            {saving ? 'Saving...' : 'Save Sharing'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── TEACHER: ASSIGN CONTENT TO STUDENTS ────────────────────────────────────────
function AssignModal({ item, onClose }) {
  const { user } = useAuthStore();
  const [students, setStudents] = useState([]);
  const [selected, setSelected] = useState([]);
  const [initialSelected, setInitialSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get(`/users/${user.id}/students`),
      api.get(`/content/${item.id}/assignments`)
    ]).then(([studentsRes, assignRes]) => {
      setStudents(studentsRes.data.students);
      setSelected(assignRes.data.studentIds);
      setInitialSelected(assignRes.data.studentIds);
    }).catch(() => setError('Failed to load assignment info.'))
      .finally(() => setLoading(false));
  }, [item.id, user.id]);

  const toggle = studentId => {
    setSelected(s => s.includes(studentId) ? s.filter(id => id !== studentId) : [...s, studentId]);
  };

  const handleSave = async () => {
    setSaving(true); setError('');
    try {
      const toAdd = selected.filter(id => !initialSelected.includes(id));
      const toRemove = initialSelected.filter(id => !selected.includes(id));
      if (toAdd.length > 0) {
        await api.post(`/content/${item.id}/assign`, { studentIds: toAdd });
      }
      for (const studentId of toRemove) {
        await api.delete(`/content/${item.id}/assign/${studentId}`);
      }
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update assignments.');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Assign "{item.title}"</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <div className="p-5 flex-1 overflow-y-auto">
          {error && <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
          <p className="text-xs text-gray-500 mb-3">Select which of your students should receive this content.</p>
          {loading ? (
            <div className="text-center py-8 text-gray-400">Loading...</div>
          ) : students.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm">You don't have any students assigned to you yet.</div>
          ) : (
            <div className="space-y-2">
              {students.map(s => (
                <label key={s.id} className="flex items-center gap-2 cursor-pointer p-2 rounded hover:bg-gray-50">
                  <input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggle(s.id)} className="rounded text-primary-700" />
                  <span className="text-sm text-gray-800">{s.fullName}</span>
                  <span className="text-xs text-gray-400">({s.email})</span>
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="flex gap-3 p-5 border-t border-gray-100">
          <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button onClick={handleSave} disabled={saving || loading} className="btn-primary flex-1">
            {saving ? 'Saving...' : 'Save Assignments'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── STUDENT: SUBMIT COMPLETED WORK ─────────────────────────────────────────────
// Shrink a phone photo (often 3–8 MB) to a JPEG that is still readable when a
// teacher zooms in, so several pages fit comfortably under the upload limit.
async function photoToJpeg(file, maxSide = 1800, quality = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(`Could not read "${file.name}". Try a JPG or PNG photo.`));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/jpeg', quality), width: canvas.width, height: canvas.height };
  } finally { URL.revokeObjectURL(url); }
}

// Several page photos -> one PDF (one photo per page, in the order shown).
async function photosToPdf(files) {
  let doc = null;
  for (const f of files) {
    const { dataUrl, width, height } = await photoToJpeg(f);
    if (!doc) doc = new jsPDF({ unit: 'px', format: [width, height], hotfixes: ['px_scaling'] });
    else doc.addPage([width, height]);
    doc.addImage(dataUrl, 'JPEG', 0, 0, width, height);
  }
  return new File([doc.output('blob')], 'my-work.pdf', { type: 'application/pdf' });
}

const MAX_SUBMIT_PAGES = 20;

function SubmitWorkModal({ item, onClose }) {
  const [loading, setLoading] = useState(true);
  const [submission, setSubmission] = useState(null);
  const [files, setFiles] = useState([]); // photos (several pages) or a single PDF
  const [previews, setPreviews] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/content/${item.id}/submission`)
      .then(({ data }) => setSubmission(data.submission))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [item.id]);

  const handleSubmit = async e => {
    e.preventDefault();
    if (files.length === 0) { setError('Please add a photo or PDF of your completed work.'); return; }
    setUploading(true); setError('');
    try {
      // One PDF goes up as-is; several photos are combined into one PDF first.
      const isPdf = files.length === 1 && files[0].type === 'application/pdf';
      const upload = isPdf ? files[0] : await photosToPdf(files);
      if (upload.size > 20 * 1024 * 1024) {
        throw new Error('The pages are too large to send together (over 20 MB). Remove a few photos or retake them at a lower quality.');
      }
      const fd = new FormData();
      fd.append('file', upload);
      const { data } = await api.post(`/content/${item.id}/submit`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setSubmission(data.submission);
      setFiles([]);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Submission failed.');
    } finally { setUploading(false); }
  };

  // Thumbnails for the chosen photos (revoked when the list changes).
  useEffect(() => {
    const urls = files.map(f => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null));
    setPreviews(urls);
    return () => urls.forEach(u => u && URL.revokeObjectURL(u));
  }, [files]);

  const addFiles = e => {
    const picked = Array.from(e.target.files || []);
    e.target.value = ''; // let the same photo be picked again
    if (!picked.length) return;
    setError('');
    const hasPdf = picked.some(f => f.type === 'application/pdf') || files.some(f => f.type === 'application/pdf');
    if (hasPdf && (files.length + picked.length > 1)) {
      setError('A PDF can only be sent on its own. Send photos together, or one PDF.');
      return;
    }
    if (files.length + picked.length > MAX_SUBMIT_PAGES) {
      setError(`You can send up to ${MAX_SUBMIT_PAGES} pages at a time.`);
      return;
    }
    setFiles(f => [...f, ...picked]);
  };
  const removeFile = i => setFiles(f => f.filter((_, idx) => idx !== i));
  const moveFile = (i, d) => setFiles(f => {
    const j = i + d;
    if (j < 0 || j >= f.length) return f;
    const next = [...f]; [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const handleDelete = async () => {
    if (!window.confirm('Delete this submission? This cannot be undone.')) return;
    setDeleting(true); setError('');
    try {
      await api.delete(`/content/submission/${submission.id}`);
      setSubmission(null);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not delete submission.');
    } finally { setDeleting(false); }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Submit — {item.title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="text-center py-6 text-gray-400">Loading...</div>
          ) : (
            <>
              {submission && (
                <div className={`p-3 rounded-lg text-sm border ${
                  submission.status === 'reviewed' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}>
                  <div className="font-medium">
                    {submission.status === 'reviewed' ? '✅ Reviewed by your teacher' : '📤 Submitted — waiting for review'}
                  </div>
                  <div className="text-xs mt-1 opacity-80">
                    {submission.fileName} · {formatIST(submission.submittedAt)}
                  </div>
                  {submission.teacherComment && (
                    <div className="text-xs mt-2 pt-2 border-t border-current border-opacity-20">
                      <span className="font-medium">Teacher's note:</span> {submission.teacherComment}
                    </div>
                  )}
                  {submission.status === 'reviewed' && (
                    <button
                      onClick={handleDelete}
                      disabled={deleting}
                      className="text-xs mt-2 pt-2 border-t border-current border-opacity-20 w-full text-left text-red-700 hover:text-red-900"
                    >
                      {deleting ? 'Deleting...' : '🗑️ Delete this submission'}
                    </button>
                  )}
                </div>
              )}
              {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {submission ? 'Replace with new pages' : 'Photos or PDF of your completed work'}
                  </label>
                  <input
                    type="file" accept=".pdf,image/*" multiple onChange={addFiles}
                    className="block w-full text-sm text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-sm file:bg-primary-50 file:text-primary-800 hover:file:bg-primary-100 cursor-pointer"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    Wrote on several pages? Add one photo per page — tap the box again to add more. They are sent together as one document, in the order shown.
                  </p>
                </div>

                {files.length > 0 && (
                  <ul className="space-y-2">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="flex items-center gap-3 p-2 border border-gray-200 rounded-lg">
                        {previews[i]
                          ? <img src={previews[i]} alt="" className="w-12 h-12 object-cover rounded" />
                          : <div className="w-12 h-12 rounded bg-gray-100 flex items-center justify-center text-xl">📄</div>}
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-gray-800">{f.type === 'application/pdf' ? 'PDF' : `Page ${i + 1}`}</div>
                          <div className="text-xs text-gray-400 truncate">{f.name}</div>
                        </div>
                        {files.length > 1 && (
                          <div className="flex flex-col">
                            <button type="button" onClick={() => moveFile(i, -1)} disabled={i === 0} className="text-xs text-gray-500 disabled:opacity-30 px-1">▲</button>
                            <button type="button" onClick={() => moveFile(i, 1)} disabled={i === files.length - 1} className="text-xs text-gray-500 disabled:opacity-30 px-1">▼</button>
                          </div>
                        )}
                        <button type="button" onClick={() => removeFile(i)} className="text-red-500 hover:text-red-700 text-lg px-1" title="Remove">×</button>
                      </li>
                    ))}
                  </ul>
                )}

                <button type="submit" disabled={uploading || files.length === 0} className="btn-primary w-full">
                  {uploading
                    ? 'Preparing & sending...'
                    : submission
                      ? 'Submit Again'
                      : files.length > 1 ? `Submit ${files.length} Pages` : 'Submit Completed Work'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── TEACHER/ADMIN: VIEW STUDENT SUBMISSIONS ────────────────────────────────────
function SubmissionsModal({ item, onClose }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [commentDrafts, setCommentDrafts] = useState({});

  const load = () => {
    setLoading(true);
    api.get(`/content/${item.id}/submissions`)
      .then(({ data }) => setRows(data.submissions))
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [item.id]);

  const handleDownload = async submissionId => {
    const { data } = await api.get(`/content/submission/${submissionId}/download`);
    window.open(data.signedUrl, '_blank');
  };

  const handleMarkReviewed = async submissionId => {
    setBusyId(submissionId);
    try {
      await api.patch(`/content/submission/${submissionId}`, {
        status: 'reviewed',
        teacherComment: commentDrafts[submissionId] || undefined,
      });
      load();
    } catch {} finally { setBusyId(null); }
  };

  const handleDelete = async submissionId => {
    if (!window.confirm('Delete this student\'s submission? This cannot be undone.')) return;
    setBusyId(submissionId);
    try {
      await api.delete(`/content/submission/${submissionId}`);
      load();
    } catch {} finally { setBusyId(null); }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Submissions — {item.title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <div className="p-5 flex-1 overflow-y-auto">
          {loading ? (
            <div className="text-center py-8 text-gray-400">Loading...</div>
          ) : rows.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm">No students are assigned to this content yet.</div>
          ) : (
            <div className="space-y-3">
              {rows.map(r => (
                <div key={r.studentId} className="border border-gray-100 rounded-lg p-3">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-medium text-sm text-gray-900">{r.studentName}</span>
                    {!r.submission ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Not submitted</span>
                    ) : r.submission.status === 'reviewed' ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800">Reviewed</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">Submitted</span>
                    )}
                  </div>
                  {r.submission && (
                    <>
                      <p className="text-xs text-gray-400 mb-2">
                        {r.submission.fileName} · {formatIST(r.submission.submittedAt)}
                      </p>
                      <div className="flex gap-2 flex-wrap items-center">
                        <button onClick={() => handleDownload(r.submission.id)} className="btn-secondary text-xs py-1 px-2">
                          📄 View / Download
                        </button>
                        {r.submission.status !== 'reviewed' ? (
                          <>
                            <input
                              type="text" placeholder="Optional note to student..."
                              value={commentDrafts[r.submission.id] || ''}
                              onChange={e => setCommentDrafts(d => ({ ...d, [r.submission.id]: e.target.value }))}
                              className="input text-xs flex-1 min-w-[140px] py-1"
                            />
                            <button
                              onClick={() => handleMarkReviewed(r.submission.id)}
                              disabled={busyId === r.submission.id}
                              className="btn-primary text-xs py-1 px-2"
                            >
                              {busyId === r.submission.id ? 'Saving...' : '✅ Mark Reviewed'}
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => handleDelete(r.submission.id)}
                            disabled={busyId === r.submission.id}
                            className="text-xs py-1 px-2 text-red-700 hover:text-red-900"
                          >
                            {busyId === r.submission.id ? 'Deleting...' : '🗑️ Delete'}
                          </button>
                        )}
                      </div>
                      {r.submission.teacherComment && (
                        <p className="text-xs text-gray-600 mt-2 pt-2 border-t border-gray-100">
                          <span className="font-medium">Your note:</span> {r.submission.teacherComment}
                        </p>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function UploadModal({ onClose, onUploaded }) {
  const [form, setForm] = useState({ title: '', category: 'Alphabet', difficulty: 'beginner', classLevel: '', contentType: '', isShared: false });
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async e => {
    e.preventDefault();
    if (!file) { setError('Please select a file.'); return; }
    if (!form.classLevel) { setError('Please select a class.'); return; }
    if (!form.contentType) { setError('Please select a content type.'); return; }
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', form.title);
      fd.append('category', form.category);
      fd.append('difficulty', form.difficulty);
      fd.append('classLevel', form.classLevel);
      fd.append('contentType', form.contentType);
      fd.append('isShared', form.isShared.toString());
      await api.post('/content', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      onUploaded();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Upload failed.');
    } finally { setUploading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">
            <span className="font-tamil">கோப்பு பதிவேற்று</span> / Upload Content
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">File (PDF or PowerPoint)</label>
            <input type="file" accept=".pdf,.pptx,.ppt" onChange={e => setFile(e.target.files[0])} required
              className="block w-full text-sm text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-sm file:bg-primary-50 file:text-primary-800 hover:file:bg-primary-100 cursor-pointer" />
            <p className="text-xs text-gray-400 mt-1">Max 50 MB. PDF is ready instantly; PowerPoint takes a minute to convert.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Title / <span className="font-tamil">தலைப்பு</span></label>
            <input type="text" className="input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select className="input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Level</label>
              <select className="input" value={form.difficulty} onChange={e => setForm(f => ({ ...f, difficulty: e.target.value }))}>
                {DIFFICULTIES.map(d => <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Class</label>
              <select className="input" value={form.classLevel} onChange={e => setForm(f => ({ ...f, classLevel: e.target.value }))} required>
                <option value="">Select class...</option>
                {CLASS_LEVELS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Content Type</label>
              <select className="input" value={form.contentType} onChange={e => setForm(f => ({ ...f, contentType: e.target.value }))} required>
                <option value="">Select type...</option>
                {CONTENT_TYPES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.isShared} onChange={e => setForm(f => ({ ...f, isShared: e.target.checked }))} className="rounded text-primary-700" />
            <span className="text-sm text-gray-700">Share with all teachers</span>
          </label>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" disabled={uploading} className="btn-primary flex-1">
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── SET CLASS/TYPE ON LEGACY CONTENT MISSING THEM ──────────────────────────────
function SetMetaModal({ item, onClose, onSaved }) {
  const [classLevel, setClassLevel] = useState(item.classLevel || '');
  const [contentType, setContentType] = useState(item.contentType || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (!classLevel || !contentType) { setError('Both fields are required.'); return; }
    setSaving(true); setError('');
    try {
      const { data } = await api.patch(`/content/${item.id}`, { classLevel, contentType });
      onSaved(data.content);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save.');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800">Set Class & Content Type</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
        </div>
        <div className="p-5 space-y-4">
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
          <p className="text-xs text-gray-500">This item was uploaded before Class and Content Type were required. Please set them now.</p>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Class</label>
            <select className="input" value={classLevel} onChange={e => setClassLevel(e.target.value)}>
              <option value="">Select class...</option>
              {CLASS_LEVELS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Content Type</label>
            <select className="input" value={contentType} onChange={e => setContentType(e.target.value)}>
              <option value="">Select type...</option>
              {CONTENT_TYPES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary flex-1">{saving ? 'Saving...' : 'Save'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ContentLibraryPage() {
  const { user } = useAuthStore();
  const [content, setContent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState('recent');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterType, setFilterType] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [showUpload, setShowUpload] = useState(false);
  const [shareItem, setShareItem] = useState(null);
  const [assignItem, setAssignItem] = useState(null);
  const [setMetaItem, setSetMetaItem] = useState(null);
  const [submitItem, setSubmitItem] = useState(null);
  const [submissionsItem, setSubmissionsItem] = useState(null);

  const load = async () => {
    try {
      const params = new URLSearchParams({ sort, page: String(page), pageSize: '20' });
      if (debouncedSearch) params.append('search', debouncedSearch);
      if (filterCategory) params.append('category', filterCategory);
      if (filterDifficulty) params.append('difficulty', filterDifficulty);
      if (filterClass) params.append('classLevel', filterClass);
      if (filterType) params.append('contentType', filterType);
      const { data } = await api.get(`/content?${params}`);
      setContent(data.content);
      setTotal(data.total ?? data.content.length);
      setTotalPages(data.totalPages ?? 1);
      // If the last item of the last page was removed, step back a page.
      if (data.page > data.totalPages) setPage(data.totalPages);
    } catch {} finally { setLoading(false); }
  };

  // Wait briefly after typing, then search the whole library (server-side).
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Any change to the search or filters goes back to page 1.
  useEffect(() => { setPage(1); }, [debouncedSearch, sort, filterCategory, filterDifficulty, filterClass, filterType]);

  useEffect(() => { load(); }, [page, debouncedSearch, sort, filterCategory, filterDifficulty, filterClass, filterType]);

  const handleDelete = async id => {
    if (!confirm('Delete this content? This cannot be undone.')) return;
    await api.delete(`/content/${id}`);
    load();
  };

  const handleShare = async item => {
    await api.patch(`/content/${item.id}`, { isShared: !item.isShared });
    setContent(c => c.map(i => i.id === item.id ? { ...i, isShared: !i.isShared } : i));
  };

  const filtered = content;

  // Page numbers to show: first, last, and a window around the current page.
  const pageNumbers = (() => {
    const nums = new Set([1, totalPages, page - 1, page, page + 1]);
    const list = [...nums].filter(n => n >= 1 && n <= totalPages).sort((a, b) => a - b);
    const out = [];
    list.forEach((n, i) => { if (i && n - list[i - 1] > 1) out.push('…'); out.push(n); });
    return out;
  })();

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">
            <span className="font-tamil">உள்ளடக்க நூலகம்</span>
          </h1>
          <p className="text-sm text-gray-500">Content Library</p>
        </div>
        {['admin', 'teacher'].includes(user?.role) && (
          <button onClick={() => setShowUpload(true)} className="btn-primary text-sm">
            + <span className="font-tamil">பதிவேற்று</span> / Upload
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-5">
        <input type="search" className="input max-w-xs text-sm" placeholder="Search / தேடு..." value={search} onChange={e => setSearch(e.target.value)} />
        <select className="input max-w-[140px] text-sm" value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
        <select className="input max-w-[140px] text-sm" value={filterDifficulty} onChange={e => setFilterDifficulty(e.target.value)}>
          <option value="">All levels</option>
          {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <select className="input max-w-[140px] text-sm" value={filterClass} onChange={e => setFilterClass(e.target.value)}>
          <option value="">All classes</option>
          {CLASS_LEVELS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select className="input max-w-[160px] text-sm" value={filterType} onChange={e => setFilterType(e.target.value)}>
          <option value="">All content types</option>
          {CONTENT_TYPES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select className="input max-w-[140px] text-sm" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="recent">Recently Added</option>
          <option value="alpha">A → Z</option>
        </select>
      </div>

      {/* Content list */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-gray-400">
          <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin mr-3" />
          Loading...
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <div className="text-4xl mb-3">📭</div>
          <p className="font-tamil text-lg">உள்ளடக்கம் இல்லை</p>
          <p className="text-sm">No content found.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(item => (
            <ContentCard
              key={item.id}
              item={item}
              onDelete={handleDelete}
              onShare={handleShare}
              onOpenTeacherShare={setShareItem}
              onOpenAssign={setAssignItem}
              onOpenSetMeta={setSetMetaItem}
              onOpenSubmit={setSubmitItem}
              onOpenSubmissions={setSubmissionsItem}
            />
          ))}
        </div>
      )}

      {/* Pagination */}
      {!loading && totalPages > 1 && (
        <div className="mt-6 flex flex-col items-center gap-2">
          <div className="flex flex-wrap items-center justify-center gap-1">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
              className="px-3 py-1.5 text-sm rounded border border-gray-200 bg-white disabled:opacity-40">‹ Prev</button>
            {pageNumbers.map((n, i) => n === '…'
              ? <span key={`gap-${i}`} className="px-2 text-gray-400">…</span>
              : <button key={n} onClick={() => setPage(n)}
                  className={`min-w-[36px] px-2 py-1.5 text-sm rounded border ${n === page ? 'bg-primary-700 text-white border-primary-700' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}>{n}</button>
            )}
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
              className="px-3 py-1.5 text-sm rounded border border-gray-200 bg-white disabled:opacity-40">Next ›</button>
          </div>
          <p className="text-xs text-gray-400">Page {page} of {totalPages} · {total} items</p>
        </div>
      )}

      {showUpload && <UploadModal onClose={() => setShowUpload(false)} onUploaded={load} />}
      {shareItem && <TeacherShareModal item={shareItem} onClose={() => setShareItem(null)} />}
      {assignItem && <AssignModal item={assignItem} onClose={() => setAssignItem(null)} />}
      {submitItem && <SubmitWorkModal item={submitItem} onClose={() => setSubmitItem(null)} />}
      {submissionsItem && <SubmissionsModal item={submissionsItem} onClose={() => setSubmissionsItem(null)} />}
      {setMetaItem && (
        <SetMetaModal
          item={setMetaItem}
          onClose={() => setSetMetaItem(null)}
          onSaved={updated => setContent(c => c.map(i => i.id === updated.id ? { ...i, ...updated } : i))}
        />
      )}
    </div>
  );
}
