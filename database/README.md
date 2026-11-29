# Nina Nails — Guia de configuração

## 1. Supabase
1. Crie um projeto em supabase.com.
2. **SQL Editor** → rode, nesta ordem (cole o conteúdo de cada arquivo): `schema.sql`, `functions.sql`, `policies.sql`.
3. **Authentication → Users → Add user**: crie o usuário da Nina (e-mail + senha, marque "Auto confirm"). Desative cadastros públicos em *Authentication → Providers → Email → "Allow new users to sign up"* (desligar).
4. Torne esse usuário administrador (SQL Editor, trocando o e-mail):
   ```sql
   insert into public.profiles (id, full_name, role)
   select id, 'Nina', 'admin' from auth.users where email = 'EMAIL-DA-NINA@exemplo.com';
   ```
5. **Authentication → URL Configuration**: em *Site URL* coloque o endereço onde o site ficará publicado e adicione `https://SEU-DOMINIO/admin.html` em *Redirect URLs* (necessário para a recuperação de senha).
6. **Project Settings → API**: copie *Project URL* e a chave **anon/publishable**. Cole em `js/supabase.js`. **Nunca use a service_role key.**
7. Confira em **Storage** que existem os buckets `gallery` e `site-media` (criados pelo `policies.sql`).

## 2. Rodar / publicar
Os arquivos usam ES Modules: precisam ser servidos por HTTP (não abra com duplo clique).
Localmente: `npx serve .` ou `python3 -m http.server 8000`. Para publicar: Netlify, Vercel, Cloudflare Pages ou GitHub Pages (pasta inteira).

## 3. Primeiro uso (no painel `/admin.html`)
- **Agenda**: marque os dias e horários reais de atendimento (todos começam *fechados*) e revise as regras (os valores iniciais são padrões técnicos neutros: 30 min, 0 min de pausa, 2 h de antecedência, 60 dias, 24 h de expiração).
- **Serviços**: informe a **duração** de cada serviço (sem ela o agendamento online fica desativado para aquele serviço). Preço e foto são opcionais.
- **Galeria**: envie as fotos reais dos trabalhos.
- **Site**: Instagram, link do Google, fotos de destaque, depoimentos (somente reais e autorizados).
- Antes de publicar: em `index.html` adicione `canonical`, `og:url` e `og:image` com o domínio real.

## 4. Roteiro de testes (precisa ser feito no SEU projeto)
Nada abaixo foi executado por quem escreveu o código; valide antes de publicar.
1. **Auth**: login correto; senha errada; usuário comum sem linha em `profiles` é barrado; recuperação de senha.
2. **RLS** (SQL Editor com `set role anon;`): `select * from appointments;` deve falhar/retornar vazio; `select * from site_settings where is_public = false;` vazio; `insert into profiles ...` deve falhar.
3. **Agendamento**: crie uma solicitação pelo site; confirme que aparece como *Pendente* no painel e que o horário some para outras clientes.
4. **Concorrência**: dispare duas chamadas simultâneas de `create_appointment_request` para o mesmo horário; apenas uma deve ter sucesso (a outra retorna `SLOT_UNAVAILABLE`).
5. **Indisponibilidade**: dia bloqueado, horário bloqueado, antecedência mínima, intervalo/almoço, serviço mais longo que o espaço livre.
6. **Expiração**: reduza `pending_expiry_minutes` para 1 e confira que o horário volta a ficar livre.
7. **Status**: confirmar, recusar, cancelar, concluir; transições inválidas são rejeitadas.
8. **Upload**: arquivo >5 MB ou de outro tipo é recusado; foto aparece na galeria; excluir remove do Storage.
9. **WhatsApp**: após solicitar, a mensagem abre preenchida; teste em Android e iPhone (o botão "Enviar mensagem" é o plano B se o navegador bloquear a nova aba).
10. **Responsividade**: 360 px, 768 px e desktop.

## Observações
- Excluir serviço com agendamentos vinculados é bloqueado pelo banco; use "Ocultar".
- Um único profissional: dois agendamentos ativos nunca se sobrepõem (constraint no banco).
- Opcional: CAPTCHA (ex.: Cloudflare Turnstile) e `pg_cron` para limpar pendentes vencidos (exemplo comentado em `functions.sql`).
