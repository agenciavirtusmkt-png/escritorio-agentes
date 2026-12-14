# Escritório de Agentes

Um escritório virtual em pixel art onde cada setor tem agentes de IA com nome e personagem.
Você acompanha em tempo real o que cada um faz, aprova mensagens e propostas, conversa com eles e chama reuniões.

**Status:** login, dados reais em tempo real, IA dos agentes (OpenAI gpt-6-luna), reuniões com IA e voz (falar e ouvir) funcionando. Sem login, dá para ver a demonstração com agentes simulados.

Funções no Supabase (`supabase/functions/`): `agentes` (rodadas de trabalho e reuniões) e `voz` (fala dos agentes e transcrição). Segredo necessário: `OPENAI_API_KEY`.

## Como rodar

Precisa do Node.js 20 ou mais novo.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm run build    # gera a versão de produção em dist/
```

## Como está organizado

```
src/
  types.ts              Formatos de dados (viram tabelas no Supabase na fase 2)
  data/agents.ts        Equipe: nomes, setores, cores dos personagens
  data/office.ts        Planta: salas, portas, mesas, caminhos entre salas
  engine/backend.ts     Contrato entre a tela e quem faz o trabalho
  engine/simulator.ts   Fase 1: agentes simulados que implementam esse contrato
  engine/supabaseBackend.ts  Fase 2: dados reais do Supabase, com tempo real
  engine/world.ts       Liga o backend ativo à interface
supabase/migrations/    Estrutura do banco (tabelas, segurança, tempo real)
  render/               Pixel art: escritório, sala de reunião e personagens
  components/           Telas: escritório, painel do agente, aprovações, reunião
```

A interface só conversa com o `AgentBackend` (`src/engine/backend.ts`). Na fase 2, um `SupabaseBackend` implementa os mesmos métodos com dados reais e o restante do app não muda.

## O que já funciona

- Mapa do escritório com 8 salas, personagens andando entre salas por portas e corredor
- Estados: trabalhando (na mesa), esperando você (vai à recepção com "!"), ocioso (vai ao lounge), em reunião
- Funil: prospecção → abordagem → sua aprovação → agendamento → proposta → sua aprovação → venda → site
- Fila de aprovações, avisos na tela, linha do tempo e custo por agente e por venda
- Chat com cada agente (respostas simuladas)
- Sala de reunião (daily) com transcrição, decisões e ata que vai para a sua aprovação
- Controle de velocidade da simulação (1x, 2x, 4x) e pausa

## Dono do escritório

Só contas cadastradas em `private.owners` veem os dados. Para liberar uma conta:
1. Supabase → Authentication → Users → Add user (e-mail e senha).
2. No SQL Editor: `insert into private.owners (user_id) select id from auth.users where email = 'seu@email.com';`

## Próximas fases

1. **Fase 2:** Supabase (tabelas de agentes, eventos, aprovações, leads) com tempo real; Rafa e Bia com IA de verdade usando um modelo barato; avisos no celular.
2. **Fase 3:** Agenda, propostas, sites por template e custo por venda real.
3. **Fase 4:** Reuniões e conversa por voz, com uma voz para cada agente.

## Publicar com o seu domínio

1. Suba este código num repositório no GitHub.
2. Conecte o repositório na Vercel (ou Netlify). Build: `npm run build`, pasta de saída: `dist`.
3. No painel da hospedagem, adicione o seu domínio e aponte o DNS como ela indicar.
