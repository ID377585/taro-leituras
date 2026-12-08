import type { BirthDetails } from '../services/natalChart'
export default function BirthDetailsFields({value,onChange}:{value:BirthDetails;onChange:(value:BirthDetails)=>void}){
 const field=(key:keyof BirthDetails,label:string,placeholder:string,type='text')=><label className="field" key={key}>{label}<input type={type} maxLength={120} placeholder={placeholder} value={value[key]??''} onChange={e=>onChange({...value,[key]:e.target.value})}/></label>
 return <div className="stack">
   <div className="kicker">Dados para o mapa astral</div>
   <p className="muted">Informe os dados conhecidos. O fuso UTC deve ser o vigente no nascimento, incluindo eventual horário de verão. Sem hora/fuso não calculamos posições planetárias; sem coordenadas não calculamos ascendente e casas.</p>
   <div className="grid cols-2">{field('time','Hora local de nascimento','','time')}{field('utcOffset','Fuso UTC no nascimento','-03:00')}</div>
   <div className="grid cols-3">{field('country','País','Brasil')}{field('state','Estado','SP')}{field('city','Cidade','São Paulo')}</div>
   <div className="grid cols-2">{field('latitude','Latitude (graus decimais)','-23.55')}{field('longitude','Longitude (graus decimais)','-46.63')}</div>
 </div>
}
