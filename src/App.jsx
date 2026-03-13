import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Upload, Key, Settings, Trash2, Cpu, MessageSquare, X, ShieldCheck, FileText, LayoutGrid, FileImage } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useRAG } from './hooks/useRAG';

const App = () => {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [apiKey, setApiKey] = useState(import.meta.env.VITE_GEMINI_API_KEY || '');
    const [showSettings, setShowSettings] = useState(false);
    const [files, setFiles] = useState([]);
    const [isTyping, setIsTyping] = useState(false);
    const chatEndRef = useRef(null);

    const { processText, askQuestion, isProcessing, hasContext, removeFileFromIndex } = useRAG();

    const handleFileUpload = async (e) => {
        if (!apiKey) {
            setShowSettings(true);
            return;
        }
        const file = e.target.files[0];
        if (file) {
            if (files.some(f => f.name === file.name)) {
                alert("File already exists in index.");
                return;
            }
            const newFile = { name: file.name, type: file.name.split('.').pop().toUpperCase() };
            setFiles(prev => [...prev, newFile]);

            try {
                setIsTyping(true);
                const summary = await processText(file, apiKey);
                setMessages(prev => [...prev, {
                    role: 'assistant',
                    content: `### 📄 File Indexed: ${file.name}\n\n**Summary:**\n${summary}`
                }]);
            } catch (err) {
                setFiles(prev => prev.filter(f => f.name !== file.name));
                alert("Indexing failed: " + err.message);
            } finally {
                setIsTyping(false);
            }
        }
    };

    const handleRemoveFile = (fileName) => {
        removeFileFromIndex(fileName);
        setFiles(prev => prev.filter(f => f.name !== fileName));
    };

    const handleSend = async () => {
        if (!input.trim() || !apiKey) return;

        const userMessage = { role: 'user', content: input };
        setMessages(prev => [...prev, userMessage]);
        const currentInput = input;
        setInput('');
        setIsTyping(true);

        try {
            const response = await askQuestion(currentInput, apiKey);
            setMessages(prev => [...prev, { role: 'assistant', content: response }]);
        } catch (error) {
            setMessages(prev => [...prev, { role: 'assistant', content: "Error: " + error.message }]);
        } finally {
            setIsTyping(false);
        }
    };

    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isTyping]);

    const getFileIcon = (ext) => {
        if (['JPG', 'JPEG', 'PNG', 'WEBP'].includes(ext)) return <FileImage size={14} color="#ec4899" />;
        if (['XLSX', 'XLS', 'CSV'].includes(ext)) return <LayoutGrid size={14} color="#10b981" />;
        if (ext === 'PDF') return <FileText size={14} color="#ef4444" />;
        return <FileText size={14} color="#8b5cf6" />;
    };

    return (
        <>
            <div className="sidebar glass-panel">
                <div className="brand">
                    <div className="brand-icon">
                        <Cpu size={22} color="white" />
                    </div>
                    <h1>RAG Assistant</h1>
                </div>

                <div className="sidebar-section">
                    <label className="section-label">Knowledge Source</label>
                    <label className="upload-zone">
                        <Upload size={22} color="#94a3b8" />
                        <span>Click to upload files</span>
                        <p style={{ fontSize: '10px', color: '#64748b', marginTop: '5px' }}>PDF, XLSX, TXT, Images</p>
                        <input
                            type="file"
                            className="hidden"
                            style={{ display: 'none' }}
                            accept=".txt,.pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp"
                            onChange={handleFileUpload}
                        />
                    </label>
                </div>

                <div className="sidebar-section" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    <label className="section-label">Index Vault ({files.length})</label>
                    <div className="file-list">
                        <AnimatePresence>
                            {files.map((file, i) => (
                                <motion.div
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    key={file.name}
                                    className="file-item"
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                        {getFileIcon(file.type)}
                                        <span className="file-name">{file.name}</span>
                                    </div>
                                    <Trash2
                                        size={14}
                                        style={{ color: '#f87171', cursor: 'pointer', flexShrink: 0 }}
                                        onClick={() => handleRemoveFile(file.name)}
                                    />
                                </motion.div>
                            ))}
                            {files.length === 0 && (
                                <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b' }}>
                                    <p style={{ fontSize: '12px' }}>No sources indexed.</p>
                                </div>
                            )}
                        </AnimatePresence>
                    </div>
                </div>

                <div className="settings-footer">
                    <button
                        onClick={() => setShowSettings(true)}
                        className="settings-btn"
                    >
                        <Settings size={18} />
                        <span>System Config</span>
                    </button>
                </div>
            </div>

            <div className="main-chat glass-panel">
                <div className="chat-header">
                    <div className="status-indicator">
                        <div className={`dot ${hasContext ? 'online' : 'offline'}`} />
                        <span>{hasContext ? 'Vector Pipeline Active' : 'Base Model Active'}</span>
                    </div>
                    {isProcessing && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div className="animate-spin" style={{ width: '12px', height: '12px', border: '2px solid #8b5cf6', borderTopColor: 'transparent', borderRadius: '50%' }} />
                            <span style={{ fontSize: '11px', color: '#8b5cf6', fontWeight: 600 }}>Analyzing Content...</span>
                        </div>
                    )}
                </div>

                <div className="messages-container">
                    {messages.length === 0 && (
                        <div className="empty-state">
                            <div className="empty-icon-wrapper">
                                <MessageSquare size={48} color="#8b5cf6" />
                            </div>
                            <h2 style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>Multimodal RAG</h2>
                            <p style={{ color: '#94a3b8', maxWidth: '340px' }}>
                                Upload PDFs, Excel sheets, or Images. I will summary the content and you can ask questions.
                            </p>
                        </div>
                    )}

                    {messages.map((m, i) => (
                        <div key={i} className={`message ${m.role === 'user' ? 'user' : 'assistant'}`}>
                            <div className="message-bubble">
                                <ReactMarkdown>{m.content}</ReactMarkdown>
                            </div>
                        </div>
                    ))}
                    {isTyping && (
                        <div className="message assistant">
                            <div className="message-bubble" style={{ display: 'flex', gap: '4px', padding: '0.75rem 1rem' }}>
                                <div className="dot online" style={{ width: '6px', height: '6px' }} />
                                <div className="dot online" style={{ width: '6px', height: '6px', animationDelay: '0.1s' }} />
                                <div className="dot online" style={{ width: '6px', height: '6px', animationDelay: '0.2s' }} />
                            </div>
                        </div>
                    )}
                    <div ref={chatEndRef} />
                </div>

                <div className="input-area">
                    <div className="input-wrapper">
                        <input
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                            placeholder={apiKey ? "Ask about your indexed files..." : "Setup API Key..."}
                            className="chat-input"
                            disabled={!apiKey}
                        />
                        <button
                            onClick={handleSend}
                            disabled={!input.trim() || !apiKey}
                            className="send-button"
                        >
                            <Send size={18} />
                        </button>
                    </div>
                    {!apiKey && (
                        <p style={{ color: '#f87171', fontSize: '11px', marginTop: '12px', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                            <ShieldCheck size={12} /> API Authentication Required
                        </p>
                    )}
                </div>
            </div>

            <AnimatePresence>
                {showSettings && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="modal-overlay"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            className="modal-content"
                        >
                            <div className="modal-header">
                                <h2 style={{ fontSize: '1.5rem', fontWeight: 600 }}>System Setup</h2>
                                <button onClick={() => setShowSettings(false)} className="close-btn"><X size={20} /></button>
                            </div>

                            <div style={{ marginBottom: '1.5rem' }}>
                                <label className="section-label">Gemini API Key</label>
                                <div className="input-wrapper" style={{ padding: '0 0.5rem' }}>
                                    <Key size={18} color="#94a3b8" style={{ marginLeft: '10px' }} />
                                    <input
                                        type="password"
                                        value={apiKey}
                                        onChange={(e) => setApiKey(e.target.value)}
                                        placeholder="Enter key..."
                                        className="chat-input"
                                    />
                                </div>
                                <p style={{ color: '#64748b', fontSize: '11px', marginTop: '10px' }}>
                                    Default key loaded from .env.
                                </p>
                            </div>

                            <button
                                onClick={() => setShowSettings(false)}
                                className="send-button"
                                style={{ width: '100%', borderRadius: '0.75rem' }}
                            >
                                Close Settings
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
};

export default App;
