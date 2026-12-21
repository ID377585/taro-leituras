const lessons=[
 ['Definir o atendimento','Escreva em uma frase o que acontece na consulta. Inclua a modalidade, a duração e o que o cliente recebe ao final. Compare a frase com a descrição do seu serviço.'],
 ['Escolher um público','Pense em três motivos que levam alguém a buscar uma leitura. Escolha um deles para a semana. Trabalhe com situações fictícias e evite reproduzir conversas de clientes.'],
 ['Apresentar sua marca','Na aba Minha marca, cadastre o nome usado nas redes, uma cor e seu serviço. Confira se a assinatura coincide com a da página de agendamento.'],
 ['Planejar a renda','Some atendimento, preparação e retorno ao cliente. Divida o tempo semanal disponível por essa duração. Compare a capacidade com a simulação em Plano de crescimento.'],
 ['Preparar o perfil','Verifique se a bio explica sua especialidade e como marcar um horário. Abra o link pelo celular e veja se chega ao serviço certo.'],
 ['Gravar um vídeo','Comece por uma pergunta, mostre uma carta e termine com um exercício. Leia em voz alta no teleprompter. Faça uma segunda tomada cortando a primeira explicação longa.'],
 ['Escrever uma abertura','Troque “Mensagem da semana” por uma cena que a pessoa reconheça. Por exemplo, “Você precisa ensaiar uma conversa antes de pedir espaço?”. Compare a retenção das duas versões.'],
 ['Convidar para uma consulta','Explique qual dúvida a pessoa pode levar e consulte sua agenda. Evite urgência inventada e promessas de reconciliação. Inclua uma única ação para o leitor.'],
 ['Cuidar do pós-consulta','Combine se o cliente deseja receber um resumo ou uma mensagem posterior. Respeite quem preferir encerrar ali. Não compartilhe depoimentos sem autorização.'],
 ['Organizar a semana','Confira os dias livres, importe a agenda externa e planeje os formatos. Separe um bloco para gravar e outro para revisar cada chamada.'],
 ['Avaliar uma campanha','Antes de investir, defina um limite de gasto e um objetivo observável. Compare o custo por reserva paga com o valor líquido de uma consulta. Sem pagamentos confirmados, registre o resultado como inconclusivo.'],
 ['Revisar o mês','Abra Resultados e selecione a campanha com mais reservas pagas. Compare com as interações nas redes. Repita um elemento de cada vez para entender se a diferença veio da pauta ou do formato.']
]
const seasons=['Recomeços','Amor-próprio','Escolhas','Renovação','Vínculos familiares','Relacionamentos','Revisão do semestre','Propósito profissional','Novos hábitos','Intuição','Gratidão','Encerramento de ciclos']
export default function Academy(){
  return <div className="stack">
    <div className="mk-advice"><div className="kicker">Tema sugerido para o mês</div>
    <h3>{seasons[new Date().getMonth()]}</h3>
    <p>Escolha uma pergunta sobre o tema. Use o planner para preparar uma reflexão, uma prática e um convite para consulta.</p></div>
    {lessons.map(([title,exercise],i)=><details key={title}><summary>{String(i+1).padStart(2,'0')} · {title}</summary><p>{exercise}</p></details>)}
  </div>
}
