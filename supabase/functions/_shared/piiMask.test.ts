import { describe, it, expect } from 'vitest';
import { maskPersonalData } from './piiMask';

describe('maskPersonalData', () => {
  it.each([
    'aluno-onda3@teste.local',
    'Joao.Silva+treino@exemplo.com.br',
  ])('mascara o e-mail %s', (email) => {
    expect(maskPersonalData(`Contato: ${email}.`)).toBe('Contato: [e-mail].');
  });

  it.each([
    '(11) 98765-4321',
    '(11)98765-4321',
    '11 98765-4321',
    '11 98765 4321',
    '11 9 8765-4321',
    '98765-4321',
    '3265-4321',
    '3265 4321',
    '32654321',
    '987654321',
    '1132654321',
    '+55 11 98765-4321',
    '+55 (11) 98765-4321',
    '+5511987654321',
    '5511987654321',
    '(11) 3265-4321',
  ])('mascara o telefone %s', (telefone) => {
    expect(maskPersonalData(`Tel: ${telefone} fim`)).toBe('Tel: [telefone] fim');
  });

  it.each([
    ['98765-4321/3265-4321', '[telefone]/[telefone]'],
    ['(11) 98765-4321/3265-4321', '[telefone]/[telefone]'],
    ['98765-4321 / 3265-4321', '[telefone] / [telefone]'],
    ['3265-4321/98765-4321/3265-0000', '[telefone]/[telefone]/[telefone]'],
  ])('mascara telefones unidos por barra %s', (entrada, saida) => {
    expect(maskPersonalData(`Tel: ${entrada} fim`)).toBe(`Tel: ${saida} fim`);
  });

  it.each(['123.456.789-09', '12345678909'])('mascara o CPF %s', (cpf) => {
    expect(maskPersonalData(`CPF ${cpf}.`)).toBe('CPF [cpf].');
  });

  it('mascara vários dados no mesmo texto sem juntar linhas', () => {
    expect(
      maskPersonalData('a-onda3@teste.local\n(11) 98765-4321\nCPF:123.456.789-09\n3x12'),
    ).toBe('[e-mail]\n[telefone]\nCPF:[cpf]\n3x12');
  });

  it.each([
    '3x12',
    '4x10-8',
    '12-10-8',
    '12/10/8',
    '15-12-10-8',
    '12 10 8 6',
    'cadência 3010',
    '3-0-1-0',
    `1'30"`,
    '1min30',
    '20 min',
    'Leg press 45°',
    '2024-01-15',
    '15/01/2024',
    'Supino 4x12 80kg 60s',
    '1000-1200 kcal',
    'Agachamento 3x15\n3010',
  ])('não mascara a prescrição %j', (texto) => {
    expect(maskPersonalData(texto)).toBe(texto);
  });

  it.each([
    ['Aluno: João da Silva', 'Aluno: [aluno]'],
    ['Aluna: Lia Modelo Prado - (41) 90000-3333', 'Aluna: [aluno] - [telefone]'],
    ['ALUNA : MARIA DE SOUZA', 'ALUNA : [aluno]'],
    ['aluna: bia fictícia - x', 'aluna: [aluno] - x'],
    ['Aluno(a): Ana-Clara D’Ávila', 'Aluno(a): [aluno]'],
    ['Nome - Pedro Souza', 'Nome - [aluno]'],
    ['Nome do aluno: Pedro Souza', 'Nome do aluno: [aluno]'],
    ['Nome completo:Pedro S. Souza', 'Nome completo:[aluno]'],
    ['Paciente– Carla Dias', 'Paciente– [aluno]'],
    ['**Cliente:** Carla Dias', '**Cliente:** [aluno]'],
    ['Atleta: | Rui Costa | 29 anos', 'Atleta: | [aluno] | 29 anos'],
    ['Aluno: Caio Andrade Idade: 29', 'Aluno: [aluno] Idade: 29'],
    ['Aluno: Caio Andrade Treino A', 'Aluno: [aluno] Treino A'],
    ['Ficha do aluno: Caio, 29 anos', 'Ficha do aluno: [aluno], 29 anos'],
    [
      'Treino A - Peito\nAluna: Lia Prado\nSupino reto 4x10',
      'Treino A - Peito\nAluna: [aluno]\nSupino reto 4x10',
    ],
  ])('troca o nome do aluno em %j', (entrada, saida) => {
    expect(maskPersonalData(entrada)).toBe(saida);
  });

  it.each([
    'Treino A - Peito e ombros',
    'Supino reto 4x10',
    'Nome: Supino reto 4x10',
    'Nome: Treino A',
    'Aluno:\nSupino reto 4x10',
    'Orientar o aluno: manter a postura',
    'O aluno - se sentir dor - deve parar',
    'Observação para o cliente: descansar 60s',
    'Exercício bom para o atleta-amador: remada',
    'Prof.: Marcos Lima - CREF 012345-G/PR',
    'Personal: Marcos Lima',
  ])('não mexe em %j', (texto) => {
    expect(maskPersonalData(texto)).toBe(texto);
  });

  it('texto vazio continua vazio', () => {
    expect(maskPersonalData('')).toBe('');
  });
});
