# Flanela Connect

MVP de aplicativo de salas privadas com chat em tempo real, voz e compartilhamento de tela usando Socket.IO + WebRTC.

## Requisitos
- Node.js 18 ou superior
- Navegador moderno (Chrome/Edge/Firefox)

## Rodar no computador
1. Extraia o ZIP e abra a pasta `flanela-connect`.
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Inicie:
   ```bash
   npm start
   ```
4. Abra `http://localhost:3000` em duas abas ou computadores na mesma rede.

## Testar com amigos
- Para testar na mesma rede Wi-Fi/LAN, um computador executa o servidor e os outros acessam `http://IP-LOCAL-DO-PC:3000`.
- Para uso pela internet, hospede o servidor Node em um serviço compatível e configure HTTPS. A captura de tela e microfone exigem contexto seguro (HTTPS ou localhost).
- O projeto inclui STUN público para tentativas de conexão. Redes restritivas podem exigir servidor TURN (ex.: coturn) e adicionar sua configuração em `public/app.js` no `rtcConfig.iceServers`.

## Recursos incluídos
- Salas por nome e convite por link
- Lista de participantes
- Chat em tempo real
- Microfone com botão de mute
- Compartilhamento de tela com áudio quando o navegador/sistema permitir
- Interface responsiva escura

## Limitações do MVP
- Sem contas, senha ou persistência de mensagens; salas são temporárias e ficam em memória.
- WebRTC mesh: funciona melhor em grupos pequenos (recomendado até 4-6 participantes, dependendo da conexão).
- A tela compartilhada é transmitida pelo navegador; permissões e captura de áudio dependem do navegador e do sistema operacional.
- O convite por link identifica a sala, não autentica o convidado. Não use para conversas sensíveis sem implementar autenticação e controle de acesso.
- Não é uma cópia completa do Discord nem um serviço hospedado; é um projeto inicial funcional para evoluir.

## Próximos passos para produção
Adicionar autenticação, salas privadas com código/convite seguro, servidor TURN, limites de uso, moderação, persistência e deploy com HTTPS.
