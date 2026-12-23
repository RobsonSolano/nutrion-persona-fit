import { memo, ReactElement, ReactNode, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient as Degrade } from 'expo-linear-gradient';
import Svg, {
  Defs,
  LinearGradient,
  Line,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Trophy } from 'lucide-react-native';
import { CapaPreset, capaValida, rotuloCapa } from '@/lib/desafioCapas';
import { colors } from '@/lib/theme';

type Props = {
  preset: string | null | undefined;
  nome?: string;
  altura: number;
  raio?: number;
  mostrarIcone?: boolean;
  /** Foto da capa; sem ela (ou se falhar ao carregar) fica a capa pronta. */
  fotoUri?: string | null;
};

const BASE = colors.surfaceMuted;

const FAIXAS_PISTA = [-40, -10, 20, 50, 80, 110];
const LISTRAS_NEON = Array.from({ length: 14 }, (_, i) => i * 10 - 30);

// Fundo em coordenadas relativas (viewBox 100x100, preserveAspectRatio="none"),
// assim serve para qualquer largura/altura sem imagem externa.
function SvgCapa({ children }: { children: ReactNode }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
      {children}
    </Svg>
  );
}

function FundoPista() {
  return (
    <SvgCapa>
      <Defs>
        <LinearGradient id="pista" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#8a3320" />
          <Stop offset="1" stopColor="#3b1410" />
        </LinearGradient>
      </Defs>
      <Rect width="100" height="100" fill="url(#pista)" />
      {FAIXAS_PISTA.map((x) => (
        <Line
          key={x}
          x1={x + 40}
          y1={0}
          x2={x}
          y2={100}
          stroke="rgba(255,255,255,0.10)"
          strokeWidth={7}
        />
      ))}
    </SvgCapa>
  );
}

function FundoVioleta() {
  return (
    <SvgCapa>
      <Defs>
        <RadialGradient id="v1" cx="0" cy="0" r="80" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="rgba(139,92,246,1)" stopOpacity={0.75} />
          <Stop offset="1" stopColor="rgba(139,92,246,1)" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="v2" cx="100" cy="100" r="70" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="rgba(56,189,248,1)" stopOpacity={0.4} />
          <Stop offset="1" stopColor="rgba(56,189,248,1)" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100" height="100" fill={BASE} />
      <Rect width="100" height="100" fill="url(#v1)" />
      <Rect width="100" height="100" fill="url(#v2)" />
    </SvgCapa>
  );
}

function FundoNeon() {
  return (
    <SvgCapa>
      <Defs>
        <RadialGradient id="n1" cx="100" cy="0" r="85" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="rgba(57,255,20,1)" stopOpacity={0.55} />
          <Stop offset="1" stopColor="rgba(57,255,20,1)" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100" height="100" fill={BASE} />
      <Rect width="100" height="100" fill="url(#n1)" />
      {LISTRAS_NEON.map((x) => (
        <Line
          key={x}
          x1={x + 30}
          y1={0}
          x2={x}
          y2={100}
          stroke="rgba(255,255,255,0.04)"
          strokeWidth={1.2}
        />
      ))}
    </SvgCapa>
  );
}

// Record exaustivo: capa nova em CAPAS sem desenho vira erro de tipo.
const FUNDOS: Record<CapaPreset, () => ReactElement> = {
  neon: FundoNeon,
  violeta: FundoVioleta,
  pista: FundoPista,
};

function CapaDesafio({ preset, nome, altura, raio = 16, mostrarIcone = true, fotoUri }: Props) {
  // Guarda qual URI falhou: uma URI nova (capa trocada) tenta de novo.
  const [uriComFalha, setUriComFalha] = useState<string | null>(null);
  const foto = fotoUri && fotoUri !== uriComFalha ? fotoUri : null;
  const p = capaValida(preset);
  const Fundo = FUNDOS[p];
  const rotulo = rotuloCapa(p, !!foto);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={nome ? `${rotulo}: ${nome}` : rotulo}
      style={{
        height: altura,
        borderRadius: raio,
        overflow: 'hidden',
        backgroundColor: BASE,
        justifyContent: 'flex-end',
      }}
    >
      <View style={StyleSheet.absoluteFill}>
        <Fundo />
      </View>
      {foto && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Image
            testID="desafio-capa-foto"
            source={{ uri: foto }}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
            onError={() => setUriComFalha(foto)}
          />
          <Degrade
            colors={['transparent', 'rgba(0,0,0,0.75)']}
            locations={[0.35, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      )}
      {mostrarIcone && !foto && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: 10,
            bottom: 8,
            opacity: 0.18,
          }}
        >
          <Trophy size={Math.max(32, Math.round(altura * 0.55))} color="#FFFFFF" />
        </View>
      )}
      {!!nome && (
        <Text
          numberOfLines={1}
          style={{
            color: '#FFFFFF',
            fontWeight: '800',
            fontSize: altura >= 120 ? 22 : 16,
            paddingHorizontal: 14,
            paddingBottom: 12,
            textShadowColor: 'rgba(0,0,0,0.6)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 6,
          }}
        >
          {nome}
        </Text>
      )}
    </View>
  );
}

export default memo(CapaDesafio);
