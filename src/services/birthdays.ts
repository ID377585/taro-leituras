export function daysUntilBirthday(birth:string|null|undefined,now=new Date()):number|null{
 if(!birth||!/^\d{4}-\d{2}-\d{2}$/.test(birth))return null
 const born=new Date(birth+'T00:00:00Z')
 if(!Number.isFinite(born.getTime())||born.toISOString().slice(0,10)!==birth)return null
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]))
 const y=Number(parts.year),m=Number(parts.month),d=Number(parts.day),today=Date.UTC(y,m-1,d)
 if(born.getTime()>today)return null
 const month=born.getUTCMonth(),day=born.getUTCDate()
 // A leap-day birthday is celebrated on February 28 in non-leap years.
 const next=(year:number)=>Date.UTC(year,month,Math.min(day,new Date(Date.UTC(year,month+1,0)).getUTCDate()))
 const candidate=next(y)>=today?next(y):next(y+1)
 return Math.round((candidate-today)/86400000)
}
export function birthdayMessage(name:string,professional:string):string{
 const first=name.trim().split(/\s+/)[0]||'você'
 return 'Feliz aniversário, '+first+'! 🎂✨\n\nQue este novo ciclo seja repleto de saúde, amor, paz, boas descobertas e motivos para sorrir. Que você encontre coragem para realizar seus sonhos, serenidade para respeitar seu tempo e alegria nas pequenas conquistas de cada dia.\n\nAgradeço pela confiança e pela oportunidade de fazer parte de um momento da sua jornada. Que seu dia seja tão especial quanto a sua história.\n\nCom carinho,\n'+(professional.trim()||'Seu profissional de Tarô Leituras')
}
