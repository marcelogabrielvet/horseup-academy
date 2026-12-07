// Camada de dados: Supabase (produção) ou Demonstração (em memória).
(function () {
  const cfg = window.APP_CONFIG || {};
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  const byPos = (a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.created_at || '').localeCompare(String(b.created_at || ''));
  const FIELDS = {
    courses: ['title', 'description', 'cover_url', 'position', 'published'],
    modules: ['course_id', 'title', 'position'],
    lessons: ['module_id', 'title', 'description', 'video_type', 'video_path', 'embed_url', 'duration_min', 'position'],
    classes: ['name', 'description', 'access_code'],
    lesson_files: ['lesson_id', 'title', 'file_path', 'file_name', 'size_bytes'],
    materials: ['class_id', 'title', 'description', 'file_path', 'file_name', 'size_bytes'],
  };
  const pick = (t, o) => Object.fromEntries(FIELDS[t].filter(k => k in o).map(k => [k, o[k]]));
  const withCounts = c => {
    c.modules = (c.modules || []).sort(byPos);
    c.lessonIds = c.modules.flatMap(m => (m.lessons || []).map(l => l.id));
    return c;
  };

  // ------------------------------------------------------------------ SUPABASE
  function makeSupabase() {
    // tipo do link de e-mail (convite / recuperação), lido antes do Supabase limpar o endereço
    const linkType = ((location.hash + location.search).match(/type=([a-z_]+)/) || [])[1] || '';
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    async function users(body) { // função "admin-users"
      const { data, error } = await sb.functions.invoke('admin-users', { body });
      if (error) { let m = ''; try { m = (await error.context.json()).error; } catch (_) {} throw new Error(m || 'Não foi possível falar com o servidor de usuários.'); }
      if (data && data.error) throw new Error(data.error);
      return data;
    }
    const ok = ({ data, error }) => { if (error) throw new Error(traduz(error.message)); return data; };
    let me = null;
    async function r2(body) { // chama a função "r2" e traduz o erro
      const { data, error } = await sb.functions.invoke('r2', { body });
      if (error) { let m = ''; try { m = (await error.context.json()).error; } catch (_) {} throw new Error(m || 'A função r2 não respondeu. Veja o passo a passo do R2 no README.'); }
      return data;
    }
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') window.dispatchEvent(new Event('pw-recovery')); });

    async function loadMe() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { me = null; return null; }
      const { data: p } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
      me = { id: session.user.id, email: session.user.email, full_name: p?.full_name || '', role: p?.role || 'student' };
      return me;
    }
    async function save(table, obj) {
      const row = pick(table, obj);
      const q = obj.id ? sb.from(table).update(row).eq('id', obj.id) : sb.from(table).insert(row);
      return ok(await q.select().single());
    }
    const del = async (table, id) => ok(await sb.from(table).delete().eq('id', id));

    return {
      mode: 'supabase', linkType,
      createUser: o => users({ action: 'create', ...o }),
      newAccessCode: user_id => users({ action: 'new_code', user_id }),
      deleteUser: user_id => users({ action: 'delete', user_id }),
      firstAccess: (email, code, password) => users({ action: 'first_access', email, code, password }),
      async markPasswordSet() { await sb.rpc('mark_password_set'); },
      session: loadMe,
      async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); return loadMe(); },
      async signUp(email, password, full_name) {
        const d = ok(await sb.auth.signUp({ email, password, options: { data: { full_name } } }));
        return d.session ? loadMe() : null;
      },
      async resetPassword(email) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] })); },
      async updatePassword(password) { ok(await sb.auth.updateUser({ password })); },
      async signOut() { await sb.auth.signOut(); me = null; },

      async getSettings() { return ok(await sb.from('settings').select('*').eq('id', 1).maybeSingle()) || {}; },
      async saveSettings(s) {
        const { id, updated_at, ...rest } = s;
        return ok(await sb.from('settings').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', 1).select().single());
      },

      async listCourses() {
        const rows = ok(await sb.from('courses').select('*, modules(id, position, lessons(id))').order('position').order('created_at'));
        return rows.map(withCounts);
      },
      async getCourseTree(id) {
        const c = ok(await sb.from('courses').select('*, modules(*, lessons(*, lesson_files(*)))').eq('id', id).single());
        withCounts(c); c.modules.forEach(m => { m.lessons = (m.lessons || []).sort(byPos); m.lessons.forEach(l => (l.lesson_files || []).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))); });
        return c;
      },
      saveCourse: o => save('courses', o), deleteCourse: id => del('courses', id),
      saveModule: o => save('modules', o), deleteModule: id => del('modules', id),
      saveLesson: o => save('lessons', o), deleteLesson: id => del('lessons', id),

      async listClasses() {
        const rows = ok(await sb.from('classes').select('*, class_courses(course_id), enrollments(user_id)').order('created_at'));
        return rows.map(c => ({ ...c, courseIds: (c.class_courses || []).map(x => x.course_id), studentIds: (c.enrollments || []).map(x => x.user_id) }));
      },
      saveClass: o => save('classes', o), deleteClass: id => del('classes', id),
      async setClassCourses(classId, ids) {
        ok(await sb.from('class_courses').delete().eq('class_id', classId));
        if (ids.length) ok(await sb.from('class_courses').insert(ids.map(course_id => ({ class_id: classId, course_id }))));
      },
      async listStudents() {
        const [ps, en] = await Promise.all([sb.from('profiles').select('*').order('email'), sb.from('enrollments').select('class_id, user_id')]);
        const enr = ok(en);
        return ok(ps).map(p => ({ ...p, classIds: enr.filter(e => e.user_id === p.id).map(e => e.class_id) }));
      },
      async addEnrollmentByEmail(classId, email) {
        const p = ok(await sb.from('profiles').select('id').ilike('email', email.trim()).maybeSingle());
        if (!p) throw new Error('Nenhuma conta com esse e-mail. Cadastre a pessoa primeiro em "+ Cadastrar usuário".');
        ok(await sb.from('enrollments').upsert({ class_id: classId, user_id: p.id }, { onConflict: 'class_id,user_id', ignoreDuplicates: true }));
      },
      async removeEnrollment(classId, userId) { ok(await sb.from('enrollments').delete().eq('class_id', classId).eq('user_id', userId)); },
      async setRole(userId, role) { ok(await sb.from('profiles').update({ role }).eq('id', userId)); },
      async joinClass(code) { return ok(await sb.rpc('join_class', { p_code: code.trim() })); },
      async myClasses() { return this.listClasses(); }, // as regras do banco já filtram as turmas do aluno

      async listMaterials(classId) { return ok(await sb.from('materials').select('*').eq('class_id', classId).order('created_at', { ascending: false })); },
      saveMaterial: o => save('materials', o), deleteMaterial: id => del('materials', id),
      saveLessonFile: o => save('lesson_files', o), deleteLessonFile: id => del('lesson_files', id),

      async myProgress() {
        if (!me) await loadMe();
        const rows = ok(await sb.from('lesson_progress').select('lesson_id').eq('user_id', me.id));
        return new Set(rows.map(r => r.lesson_id));
      },
      async setProgress(lessonId, done) {
        if (done) ok(await sb.from('lesson_progress').upsert({ user_id: me.id, lesson_id: lessonId }, { onConflict: 'user_id,lesson_id', ignoreDuplicates: true }));
        else ok(await sb.from('lesson_progress').delete().eq('user_id', me.id).eq('lesson_id', lessonId));
      },

      async lastWatched() {
        if (!me) await loadMe();
        return ok(await sb.from('last_watched').select('*').eq('user_id', me.id).order('updated_at', { ascending: false }));
      },
      async setLastWatched(course_id, lesson_id) {
        if (!me) await loadMe();
        ok(await sb.from('last_watched').upsert({ user_id: me.id, course_id, lesson_id, updated_at: new Date().toISOString() }, { onConflict: 'user_id,course_id' }));
      },
      async listComments(lesson_id) { return ok(await sb.from('lesson_comments').select('*').eq('lesson_id', lesson_id).order('created_at', { ascending: false })); },
      async addComment(lesson_id, body) { if (!me) await loadMe(); return ok(await sb.from('lesson_comments').insert({ lesson_id, body, user_id: me.id }).select().single()); },
      async deleteComment(id) { ok(await sb.from('lesson_comments').delete().eq('id', id)); },
      // dúvidas privadas (aluno → administração)
      async listQuestions(o = {}) {
        if (!me) await loadMe();
        let q = sb.from('lesson_questions').select('*').order('created_at', { ascending: false }).limit(300);
        if (o.lesson_id) q = q.eq('lesson_id', o.lesson_id);
        if (o.mine) q = q.eq('user_id', me.id);
        return ok(await q);
      },
      async askQuestion(lesson_id, body) { if (!me) await loadMe(); return ok(await sb.from('lesson_questions').insert({ lesson_id, body, user_id: me.id }).select().single()); },
      async answerQuestion(id, answer) { return ok(await sb.from('lesson_questions').update({ answer, admin_read: true }).eq('id', id).select().single()); },
      async markQuestion(id, admin_read) { ok(await sb.from('lesson_questions').update({ admin_read }).eq('id', id)); },
      async deleteQuestion(id) { ok(await sb.from('lesson_questions').delete().eq('id', id)); },
      async countNewQuestions() { const { count, error } = await sb.from('lesson_questions').select('id', { count: 'exact', head: true }).eq('admin_read', false); return error ? 0 : count || 0; },
      async countMyNewAnswers() { if (!me) await loadMe(); const { count, error } = await sb.from('lesson_questions').select('id', { count: 'exact', head: true }).eq('user_id', me.id).eq('student_read', false); return error ? 0 : count || 0; },
      async markAnswersSeen() { await sb.rpc('mark_my_answers_seen'); },
      async updateMyName(name) { ok(await sb.rpc('update_my_name', { p_name: name })); if (me) me.full_name = name; },

      // ---- vídeos: Cloudflare R2 (via função "r2") ou Supabase Storage
      async videoUrl(lesson, seconds) {
        if (String(lesson.video_path).startsWith('r2:')) {
          return (await r2({ action: 'play', lesson_id: lesson.id, seconds })).url;
        }
        return this.signedUrl('videos', lesson.video_path, seconds);
      },
      async uploadVideo(courseId, file, onProgress) {
        const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
        if (cfg.VIDEO_STORAGE !== 'r2') return this.upload('videos', `${courseId}/${uid()}.${ext}`, file, onProgress);
        const data = await r2({ action: 'upload', course_id: courseId, ext });
        await new Promise((res, rej) => {
          const x = new XMLHttpRequest();
          x.open('PUT', data.url);
          if (file.type) x.setRequestHeader('Content-Type', file.type);
          x.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
          x.onload = () => x.status < 300 ? res() : rej(new Error('O R2 recusou o envio (' + x.status + '). Confira o CORS do bucket (README).'));
          x.onerror = () => rej(new Error('Falha ao enviar ao R2. Confira o CORS do bucket (README).'));
          x.send(file);
        });
        return data.path;
      },
      async removeVideos(paths) {
        paths = paths.filter(Boolean);
        const inR2 = paths.filter(p => p.startsWith('r2:')), local = paths.filter(p => !p.startsWith('r2:'));
        if (inR2.length) await r2({ action: 'delete', paths: inR2 });
        await this.removeFiles('videos', local);
      },

      // Upload com barra de progresso (XHR direto na API de Storage)
      async upload(bucket, path, file, onProgress) {
        const { data: { session } } = await sb.auth.getSession();
        const url = `${cfg.SUPABASE_URL}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
        await new Promise((res, rej) => {
          const x = new XMLHttpRequest();
          x.open('POST', url);
          x.setRequestHeader('Authorization', 'Bearer ' + session.access_token);
          x.setRequestHeader('apikey', cfg.SUPABASE_ANON_KEY);
          x.setRequestHeader('x-upsert', 'true');
          if (file.type) x.setRequestHeader('Content-Type', file.type);
          x.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
          x.onload = () => {
            if (x.status < 300) return res();
            let msg = x.responseText; try { msg = JSON.parse(x.responseText).message || msg; } catch (_) {}
            rej(new Error(traduz(msg || 'Falha no upload (' + x.status + ')')));
          };
          x.onerror = () => rej(new Error('Falha de conexão durante o upload.'));
          x.send(file);
        });
        return path;
      },
      async signedUrl(bucket, path, seconds = 120) { return ok(await sb.storage.from(bucket).createSignedUrl(path, seconds)).signedUrl; },
      publicUrl(bucket, path) { return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl; },
      async removeFiles(bucket, paths) { paths = paths.filter(Boolean); if (paths.length) await sb.storage.from(bucket).remove(paths); },
    };
  }

  function traduz(m) {
    const map = [
      [/Invalid login credentials/i, 'E-mail ou senha incorretos.'],
      [/Email not confirmed/i, 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada).'],
      [/User already registered/i, 'Este e-mail já tem conta. Use "Entrar".'],
      [/Password should be at least/i, 'A senha precisa ter pelo menos 6 caracteres.'],
      [/exceeded the maximum allowed size|Payload too large|413/i, 'Arquivo maior que o limite do seu plano Supabase (veja o README).'],
      [/row-level security|permission denied/i, 'Você não tem permissão para esta ação.'],
      [/invalid_code|código inválido/i, 'Código de turma inválido.'],
    ];
    for (const [re, t] of map) if (re.test(m)) return t;
    return m;
  }

  // ------------------------------------------------------------------ DEMONSTRAÇÃO
  function makeDemo() {
    let n = 0; const ts = () => new Date(Date.now() - 9e8 + (n++) * 6e4).toISOString();
    const D = {
      settings: {
        id: 1, platform_name: 'HorseUp Academy', logo_url: 'assets/logo-horseup.png', favicon_url: 'assets/favicon.png', banner_url: '', logo_tagline: 'Academy',
        primary_color: '#071739', accent_color: '#f5a858', bg_color: '#ffffff',
        welcome_title: 'Bem-vindo(a) à sua jornada!',
        welcome_text: 'Assista às aulas no seu ritmo, acompanhe seu progresso e acesse os materiais exclusivos da sua turma.',
        support_contact: 'suporte@suaescola.com.br', watermark: true,
      },
      users: [
        { id: 'u-admin', email: 'admin@demo.com', password: 'demo123', full_name: 'Professora Demo', role: 'admin', password_set: true, created_at: ts() },
        { id: 'u-aluno', email: 'aluno@demo.com', password: 'demo123', full_name: 'Aluno Demo', role: 'student', password_set: true, created_at: ts() },
        { id: 'u-ana', email: 'ana@exemplo.com', password: 'x', full_name: 'Ana Ribeiro', role: 'student', password_set: false, created_at: ts() },
      ],
      classes: [
        { id: 'c1', name: 'Turma Março 2026', description: 'Turma regular com acesso aos cursos principais.', access_code: 'MARCO26', created_at: ts() },
        { id: 'c2', name: 'Turma VIP', description: 'Mentoria em grupo + conteúdos bônus.', access_code: 'VIP2026', created_at: ts() },
      ],
      courses: [
        { id: 'k1', title: 'Anatomia Equina Essencial', description: 'Do esqueleto aos tecidos moles: a base para todo o resto do curso.', cover_url: '', position: 1, published: true, created_at: ts() },
        { id: 'k2', title: 'Clínica na Prática', description: 'Exame clínico passo a passo e discussão de casos reais.', cover_url: '', position: 2, published: true, created_at: ts() },
        { id: 'k3', title: 'Bônus: Gestão do Consultório', description: 'Precificação, agenda e relacionamento com clientes.', cover_url: '', position: 3, published: true, created_at: ts() },
      ],
      class_courses: [['c1', 'k1'], ['c1', 'k2'], ['c2', 'k1'], ['c2', 'k2'], ['c2', 'k3']].map(([class_id, course_id]) => ({ class_id, course_id })),
      modules: [
        { id: 'm1', course_id: 'k1', title: 'Boas-vindas', position: 1 },
        { id: 'm2', course_id: 'k1', title: 'Sistema locomotor', position: 2 },
        { id: 'm3', course_id: 'k2', title: 'Exame clínico', position: 1 },
        { id: 'm4', course_id: 'k2', title: 'Casos reais', position: 2 },
        { id: 'm5', course_id: 'k3', title: 'Organização do negócio', position: 1 },
      ],
      lessons: [
        ['l1', 'm1', 'Como aproveitar o curso', 6], ['l2', 'm1', 'Material de apoio e comunidade', 4],
        ['l3', 'm2', 'Ossos do membro torácico', 18], ['l4', 'm2', 'Articulações e ligamentos', 22], ['l5', 'm2', 'Casco: estrutura e função', 25],
        ['l6', 'm3', 'Anamnese completa', 15], ['l7', 'm3', 'Sinais vitais', 12], ['l8', 'm4', 'Caso 1: claudicação', 30], ['l9', 'm4', 'Caso 2: cólica', 28],
        ['l10', 'm5', 'Quanto cobrar pela consulta', 20],
      ].map(([id, module_id, title, duration_min], i) => ({ id, module_id, title, duration_min, description: 'Descrição da aula de exemplo. No painel você escreve o resumo, links e observações.', video_type: 'upload', video_path: '', embed_url: '', position: i, created_at: ts() })),
      enrollments: [{ class_id: 'c1', user_id: 'u-aluno' }, { class_id: 'c1', user_id: 'u-ana' }, { class_id: 'c2', user_id: 'u-ana' }],
      materials: [
        { id: 'f1', class_id: 'c1', title: 'Apostila de Anatomia', description: 'PDF com todas as pranchas do módulo 2.', file_path: '', file_name: 'apostila-anatomia.pdf', size_bytes: 2480000, created_at: ts() },
        { id: 'f2', class_id: 'c1', title: 'Ficha de exame clínico', description: 'Modelo editável para usar no atendimento.', file_path: '', file_name: 'ficha-exame-clinico.xlsx', size_bytes: 86000, created_at: ts() },
        { id: 'f3', class_id: 'c2', title: 'Roteiro da mentoria', description: 'Pauta dos encontros ao vivo da turma VIP.', file_path: '', file_name: 'roteiro-mentoria.pdf', size_bytes: 412000, created_at: ts() },
      ],
      progress: [{ user_id: 'u-aluno', lesson_id: 'l1' }, { user_id: 'u-aluno', lesson_id: 'l2' }, { user_id: 'u-aluno', lesson_id: 'l3' }],
      lesson_files: [
        { id: 'lf1', lesson_id: 'l3', title: 'Prancha — ossos do membro torácico', file_path: '', file_name: 'prancha-membro-toracico.pdf', size_bytes: 1830000, created_at: ts() },
        { id: 'lf2', lesson_id: 'l3', title: 'Slides da aula', file_path: '', file_name: 'slides-aula-3.pptx', size_bytes: 5400000, created_at: ts() },
        { id: 'lf3', lesson_id: 'l7', title: 'Tabela de sinais vitais', file_path: '', file_name: 'sinais-vitais.xlsx', size_bytes: 42000, created_at: ts() },
      ],
      last: [{ user_id: 'u-aluno', course_id: 'k1', lesson_id: 'l3', updated_at: ts() }],
      comments: [{ id: 'cm1', lesson_id: 'l3', user_id: 'u-ana', author_name: 'Ana Ribeiro', body: 'Aula excelente! A parte das pranchas ajudou muito.', created_at: ts() }],
      blobs: {},
    };
    D.questions = [
      { id: 'q1', lesson_id: 'l4', user_id: 'u-ana', author_name: 'Ana Ribeiro', author_email: 'ana@exemplo.com', lesson_title: 'Articulações e ligamentos', course_id: 'k1', course_title: 'Anatomia Equina Essencial', body: 'Fiquei com dúvida na diferença entre o ligamento suspensor e o ligamento sesamoideo distal. Na prática, como eu diferencio no ultrassom?', answer: null, answered_at: null, admin_read: false, student_read: true, created_at: ts() },
      { id: 'q2', lesson_id: 'l3', user_id: 'u-aluno', author_name: 'Aluno Demo', author_email: 'aluno@demo.com', lesson_title: 'Ossos do membro torácico', course_id: 'k1', course_title: 'Anatomia Equina Essencial', body: 'Não consegui abrir a prancha pelo celular, aparece em branco.', answer: 'Oi! Atualizamos o arquivo, agora abre no celular também. Se continuar, me avise por aqui.', answered_at: ts(), admin_read: true, student_read: false, created_at: ts() },
    ];
    let me = null;
    const wait = (v) => new Promise(r => setTimeout(() => r(v), 60));
    const isAdmin = () => me && me.role === 'admin';
    const myClassIds = () => D.enrollments.filter(e => e.user_id === me?.id).map(e => e.class_id);
    const canCourse = id => isAdmin() || D.class_courses.some(cc => cc.course_id === id && myClassIds().includes(cc.class_id));
    const tree = c => ({ ...c, modules: D.modules.filter(m => m.course_id === c.id).sort(byPos).map(m => ({ ...m, lessons: D.lessons.filter(l => l.module_id === m.id).sort(byPos).map(l => ({ ...l, lesson_files: D.lesson_files.filter(x => x.lesson_id === l.id) })) })) });
    const save = (table, o) => {
      const row = pick(table, o);
      if (o.id) { const r = D[table].find(x => x.id === o.id); Object.assign(r, row); return wait({ ...r }); }
      const r = { id: uid(), created_at: new Date().toISOString(), ...row }; D[table].push(r); return wait({ ...r });
    };
    const del = (table, id) => { D[table] = D[table].filter(x => x.id !== id); cascade(); return wait(); };
    function cascade() {
      const cs = new Set(D.courses.map(c => c.id)); D.modules = D.modules.filter(m => cs.has(m.course_id));
      const ms = new Set(D.modules.map(m => m.id)); D.lessons = D.lessons.filter(l => ms.has(l.module_id));
      const ls = new Set(D.lessons.map(l => l.id)); D.lesson_files = D.lesson_files.filter(x => ls.has(x.lesson_id));
      const cl = new Set(D.classes.map(c => c.id));
      D.class_courses = D.class_courses.filter(x => cl.has(x.class_id) && cs.has(x.course_id));
      D.enrollments = D.enrollments.filter(x => cl.has(x.class_id)); D.materials = D.materials.filter(x => cl.has(x.class_id));
    }
    const pub = u => { const { password, code, ...r } = u; return r; };

    const demoCode = () => Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    const exp = () => new Date(Date.now() + 14 * 864e5).toISOString();
    return {
      mode: 'demo', linkType: '',
      async createUser(o) {
        const email = String(o.email).trim().toLowerCase();
        if (D.users.some(u => u.email.toLowerCase() === email)) throw new Error('Já existe um usuário com esse e-mail.');
        const u = { id: uid(), email, full_name: o.full_name, role: o.role === 'admin' ? 'admin' : 'student', password: null, password_set: false, created_at: new Date().toISOString() };
        u.code = demoCode(); D.users.push(u);
        (o.class_ids || []).forEach(class_id => D.enrollments.push({ class_id, user_id: u.id }));
        return wait({ id: u.id, email, emailed: true, code: u.code, expires_at: exp() });
      },
      async newAccessCode(id) { const u = D.users.find(x => x.id === id); u.code = demoCode(); return { id, email: u.email, emailed: true, code: u.code, expires_at: exp() }; },
      async deleteUser(id) { D.users = D.users.filter(u => u.id !== id); D.enrollments = D.enrollments.filter(e => e.user_id !== id); },
      async firstAccess(email, code, password) {
        const u = D.users.find(x => x.email.toLowerCase() === email.trim().toLowerCase());
        if (!u || !u.code || u.code !== code.trim().toUpperCase()) throw new Error('E-mail ou código de acesso incorreto, ou código vencido.');
        if (password.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
        u.password = password; u.password_set = true; u.code = null;
      },
      async markPasswordSet() { if (me) me.password_set = true; },
      async session() { return me ? pub(me) : null; },
      async signIn(email, password) {
        const u = D.users.find(x => x.email.toLowerCase() === email.trim().toLowerCase() && x.password === password);
        if (!u) throw new Error('E-mail ou senha incorretos. (Demo: admin@demo.com ou aluno@demo.com, senha demo123)');
        me = u; return wait(pub(u));
      },
      async signUp(email, password, full_name) {
        if (D.users.some(x => x.email.toLowerCase() === email.toLowerCase())) throw new Error('Este e-mail já tem conta. Use "Entrar".');
        if (password.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
        me = { id: uid(), email, password, full_name, role: 'student', created_at: new Date().toISOString() }; D.users.push(me); return wait(pub(me));
      },
      async resetPassword() { return wait(); },
      async updatePassword(p) { if (me) me.password = p; },
      async signOut() { me = null; },
      async getSettings() { return wait({ ...D.settings }); },
      async saveSettings(s) { Object.assign(D.settings, s); return wait({ ...D.settings }); },
      async listCourses() { return wait(D.courses.filter(c => canCourse(c.id) && (c.published || isAdmin())).sort(byPos).map(c => withCounts(tree(c)))); },
      async getCourseTree(id) {
        const c = D.courses.find(x => x.id === id);
        if (!c || !canCourse(id)) throw new Error('Curso não encontrado ou sem acesso.');
        return wait(withCounts(tree(c)));
      },
      saveCourse: o => save('courses', o), deleteCourse: id => del('courses', id),
      saveModule: o => save('modules', o), deleteModule: id => del('modules', id),
      saveLesson: o => save('lessons', o), deleteLesson: id => del('lessons', id),
      async listClasses() {
        const list = isAdmin() ? D.classes : D.classes.filter(c => myClassIds().includes(c.id));
        return wait(list.map(c => ({ ...c, courseIds: D.class_courses.filter(x => x.class_id === c.id).map(x => x.course_id), studentIds: D.enrollments.filter(x => x.class_id === c.id).map(x => x.user_id) })));
      },
      saveClass: o => {
        if (D.classes.some(c => c.access_code.toLowerCase() === String(o.access_code).toLowerCase() && c.id !== o.id)) return Promise.reject(new Error('Já existe uma turma com esse código.'));
        return save('classes', o);
      },
      deleteClass: id => del('classes', id),
      async setClassCourses(classId, ids) { D.class_courses = D.class_courses.filter(x => x.class_id !== classId).concat(ids.map(course_id => ({ class_id: classId, course_id }))); },
      async listStudents() { return wait(D.users.map(u => ({ ...pub(u), classIds: D.enrollments.filter(e => e.user_id === u.id).map(e => e.class_id) }))); },
      async addEnrollmentByEmail(classId, email) {
        const u = D.users.find(x => x.email.toLowerCase() === email.trim().toLowerCase());
        if (!u) throw new Error('Nenhuma conta com esse e-mail. Cadastre a pessoa primeiro em "+ Cadastrar usuário".');
        if (!D.enrollments.some(e => e.class_id === classId && e.user_id === u.id)) D.enrollments.push({ class_id: classId, user_id: u.id });
      },
      async removeEnrollment(classId, userId) { D.enrollments = D.enrollments.filter(e => !(e.class_id === classId && e.user_id === userId)); },
      async setRole(userId, role) { D.users.find(u => u.id === userId).role = role; },
      async joinClass(code) {
        const c = D.classes.find(x => x.access_code.toLowerCase() === code.trim().toLowerCase());
        if (!c) throw new Error('Código de turma inválido.');
        if (!D.enrollments.some(e => e.class_id === c.id && e.user_id === me.id)) D.enrollments.push({ class_id: c.id, user_id: me.id });
        return c.name;
      },
      async myClasses() { return this.listClasses(); },
      async listMaterials(classId) { return wait(D.materials.filter(m => m.class_id === classId).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
      saveMaterial: o => save('materials', o), deleteMaterial: id => del('materials', id),
      saveLessonFile: o => save('lesson_files', o), deleteLessonFile: id => del('lesson_files', id),
      async myProgress() { return new Set(D.progress.filter(p => p.user_id === me.id).map(p => p.lesson_id)); },
      async setProgress(lessonId, done) {
        D.progress = D.progress.filter(p => !(p.user_id === me.id && p.lesson_id === lessonId));
        if (done) D.progress.push({ user_id: me.id, lesson_id: lessonId });
      },
      async lastWatched() { return D.last.filter(x => x.user_id === me.id).sort((a, b) => b.updated_at.localeCompare(a.updated_at)); },
      async setLastWatched(course_id, lesson_id) {
        D.last = D.last.filter(x => !(x.user_id === me.id && x.course_id === course_id));
        D.last.push({ user_id: me.id, course_id, lesson_id, updated_at: new Date().toISOString() });
      },
      async listComments(lesson_id) { return wait(D.comments.filter(c => c.lesson_id === lesson_id).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
      async addComment(lesson_id, body) { const c = { id: uid(), lesson_id, user_id: me.id, author_name: me.full_name || me.email.split('@')[0], body, created_at: new Date().toISOString() }; D.comments.push(c); return wait(c); },
      async deleteComment(id) { D.comments = D.comments.filter(c => c.id !== id); },
      async listQuestions(o = {}) {
        let r = isAdmin() && !o.mine ? D.questions : D.questions.filter(q => q.user_id === me.id);
        if (o.lesson_id) r = r.filter(q => q.lesson_id === o.lesson_id);
        return wait(r.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).map(q => ({ ...q })));
      },
      async askQuestion(lesson_id, body) {
        const l = D.lessons.find(x => x.id === lesson_id), m = D.modules.find(x => x.id === l?.module_id), c = D.courses.find(x => x.id === m?.course_id);
        const q = { id: uid(), lesson_id, user_id: me.id, author_name: me.full_name || me.email.split('@')[0], author_email: me.email, lesson_title: l?.title || '', course_id: c?.id, course_title: c?.title || '', body, answer: null, answered_at: null, admin_read: false, student_read: true, created_at: new Date().toISOString() };
        D.questions.push(q); return wait({ ...q });
      },
      async answerQuestion(id, answer) { const q = D.questions.find(x => x.id === id); Object.assign(q, { answer, answered_at: answer ? new Date().toISOString() : null, admin_read: true, student_read: !answer }); return wait({ ...q }); },
      async markQuestion(id, read) { D.questions.find(x => x.id === id).admin_read = read; },
      async deleteQuestion(id) { D.questions = D.questions.filter(x => x.id !== id); },
      async countNewQuestions() { return D.questions.filter(q => !q.admin_read).length; },
      async countMyNewAnswers() { return me ? D.questions.filter(q => q.user_id === me.id && !q.student_read).length : 0; },
      async markAnswersSeen() { D.questions.forEach(q => { if (q.user_id === me.id) q.student_read = true; }); },
      async updateMyName(name) { me.full_name = name; },
      async videoUrl(lesson) { return D.blobs['videos/' + lesson.video_path] || null; },
      async uploadVideo(courseId, file, onProgress) { return this.upload('videos', `${courseId}/${uid()}.mp4`, file, onProgress); },
      async removeVideos() {},
      async upload(bucket, path, file, onProgress) {
        for (let i = 1; i <= 10; i++) { await new Promise(r => setTimeout(r, 70)); onProgress && onProgress(i / 10); }
        D.blobs[bucket + '/' + path] = URL.createObjectURL(file);
        return path;
      },
      async signedUrl(bucket, path) { return D.blobs[bucket + '/' + path] || null; },
      publicUrl(bucket, path) { return D.blobs[bucket + '/' + path] || ''; },
      async removeFiles() {},
    };
  }

  const useSb = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase;
  window.api = useSb ? makeSupabase() : makeDemo();
  window.newId = uid;
})();
