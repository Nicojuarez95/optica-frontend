import { createRoot } from 'react-dom/client';
import { fecha, money } from '../lib/format';
import { APP_NAME } from '../lib/constants';

const cell = { border: '1px solid #999', padding: '5px 6px', textAlign: 'center' };

function Seccion({ p, paciente, profile, tipo }) {
  const esOptica = tipo === 'DUPLICADO ÓPTICA';
  return (
    <div style={{ padding: '6mm 4mm', fontFamily: 'Inter, Arial, sans-serif', color: '#111', fontSize: '10pt' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #1d5ef1', paddingBottom: '6px', marginBottom: '8px' }}>
        <div>
          <div style={{ fontSize: '14pt', fontWeight: 700, color: '#1d5ef1' }}>{profile?.nombre_optica || APP_NAME}</div>
          {profile?.direccion_optica && <div style={{ fontSize: '8.5pt', color: '#555' }}>{profile.direccion_optica}</div>}
          {profile?.telefono && <div style={{ fontSize: '8.5pt', color: '#555' }}>Tel: {profile.telefono}</div>}
        </div>
        <div style={{ textAlign: 'right', fontSize: '9pt' }}>
          <div style={{ fontWeight: 700, fontSize: '9pt', letterSpacing: '.05em' }}>{tipo}</div>
          <div><strong>N°:</strong> {p.numero_comprobante || 'S/N'}</div>
          <div><strong>Fecha:</strong> {fecha(p.fecha)}</div>
          {p.fecha_prometida && <div><strong>Entrega:</strong> {p.fecha_prometida}</div>}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
        <div><strong>Paciente:</strong> {paciente.nombre_completo}{paciente.telefono ? ` · Tel: ${paciente.telefono}` : ''}</div>
        <div><strong>Óptico:</strong> {p.optometrista_responsable || profile?.name || '—'}{profile?.matricula ? ` · M.P. ${profile.matricula}` : ''}</div>
      </div>

      {esOptica && (
        <>
          {p.diagnostico && <p style={{ margin: '6px 0' }}><strong>Diagnóstico:</strong> {p.diagnostico}</p>}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt', margin: '8px 0' }}>
            <thead>
              <tr style={{ background: '#eef3ff' }}>
                {['OJO', 'ESFÉRICO', 'CILÍNDRICO', 'EJE', 'ADICIÓN', 'DP'].map((h) => <th key={h} style={cell}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ ...cell, fontWeight: 700 }}>OD</td>
                <td style={cell}>{p.od_esfera || '-'}</td><td style={cell}>{p.od_cilindro || '-'}</td><td style={cell}>{p.od_eje || '-'}</td>
                <td rowSpan={2} style={cell}>{p.adicion || '-'}</td><td rowSpan={2} style={cell}>{p.dp || '-'}</td>
              </tr>
              <tr>
                <td style={{ ...cell, fontWeight: 700 }}>OI</td>
                <td style={cell}>{p.oi_esfera || '-'}</td><td style={cell}>{p.oi_cilindro || '-'}</td><td style={cell}>{p.oi_eje || '-'}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <div style={{ display: 'flex', gap: '10mm', marginTop: '6px' }}>
        <div style={{ flex: 1 }}><strong>Conceptos:</strong> {p.descripcion_conceptos || '—'}</div>
        <table style={{ width: '70mm', fontSize: '9.5pt' }}>
          <tbody>
            <tr><td>Subtotal</td><td style={{ textAlign: 'right' }}>{money(p.subtotal)}</td></tr>
            <tr><td>Descuento ({Number(p.descuento_porcentaje) || 0}%)</td><td style={{ textAlign: 'right' }}>−{money(p.monto_descuento)}</td></tr>
            <tr style={{ fontWeight: 700 }}><td>TOTAL</td><td style={{ textAlign: 'right' }}>{money(p.total_neto)}</td></tr>
            <tr><td>Entregado ({p.metodo_pago || '—'})</td><td style={{ textAlign: 'right' }}>{money(p.monto_entregado)}</td></tr>
            <tr style={{ fontWeight: 700 }}><td>SALDO</td><td style={{ textAlign: 'right' }}>{money(p.saldo_pendiente)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Comprobante(props) {
  return (
    <div>
      <Seccion {...props} tipo="ORIGINAL PACIENTE" />
      <div style={{ textAlign: 'center', color: '#888', fontSize: '8pt', margin: '3mm 0', borderTop: '1px dashed #999', paddingTop: '2mm' }}>✂ cortar aquí</div>
      <Seccion {...props} tipo="DUPLICADO ÓPTICA" />
    </div>
  );
}

/** Renderiza el comprobante en #print-root y abre el diálogo de impresión (o guardar como PDF). */
export function imprimirComprobante(prescripcion, paciente, profile) {
  const el = document.getElementById('print-root');
  const root = createRoot(el);
  root.render(<Comprobante p={prescripcion} paciente={paciente} profile={profile} />);
  const cleanup = () => { root.unmount(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => window.print(), 150);
}
