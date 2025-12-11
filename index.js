require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const app = express();

app.use(cors());
app.use(express.json());

// --- CONFIGURAÇÕES ---
const KOMMO_SUBDOMAIN = process.env.KOMMO_SUBDOMAIN; 
const KOMMO_TOKEN = process.env.KOMMO_ACCESS_TOKEN;

// IDs DOS FUNIS
const PIPELINE_B2C_ID = 12168451; 
const PIPELINE_B2B_ID = 11469831; 

// IDs DOS CAMPOS (CUSTOM FIELDS)
const ID_CAMPO_PRODUTO = 558892;
const ID_CAMPO_POSICAO = 554494; // Cargo

// 👇 COLOQUE O ID REAL DO CAMPO "CANAL DE ORIGEM" AQUI 👇
const ID_CANAL_ORIGEM = 1025932; 


app.post('/lead', async (req, res) => {
    console.log("📥 Payload recebido do Great Pages...");
    
    try {
        const dados = req.body;
        console.log("\n==================================================");
        console.log("🔍 NOVA REQUISIÇÃO RECEBIDA!");
        console.log("🔑 Chaves encontradas:", Object.keys(dados));
        console.log("📦 Payload Completo:\n", JSON.stringify(dados, null, 2));
        console.log("==================================================\n");
        
        // 1. Normalização dos Dados
        const nome = dados.nome || dados.name || dados.nome_completo || dados["nome-completo"] || "Lead Site";
        const email = dados.email || dados["e-mail"] || dados["e-mail-empresarial"] || dados["seu-melhor-e-mail"] || "";
        
        let rawPhone = dados.telefone || dados.phone || dados.celular || dados.whatsapp ||  dados["telefone-whatsapp"] || "";
        const telefone = String(rawPhone).replace(/\D/g, ''); 

        const empresa = dados.empresa || dados["nome-da-empresa"] || dados.razao_social;
        const cargo = dados.cargo || dados.role || dados.funcao;
        
        const origem_produto = dados.origem_produto; 
        const utm_source = dados.utm_source;

        // 2. Lógica de Canal de Origem (Google Ads vs Meta Ads)
        // Padrão: Google Ads
        let canalOrigemFinal = "Google Ads (site)"; 

        if (utm_source) {
            const sourceLower = utm_source.toLowerCase();
            
            // Se tiver "meta" (metaAds, meta, facebook, instagram), muda para Meta Ads
            if (sourceLower.includes('meta') || sourceLower.includes('facebook') || sourceLower.includes('instagram')) {
                canalOrigemFinal = "Meta Ads";
            }
            // OBS: Se for "google", "{utm_source}" ou vazio, ele mantém o padrão "Google Ads" definido acima.
        }

        // 3. Lógica de Negócio (Produto e Pipeline)
        let targetPipelineId = PIPELINE_B2C_ID; 
        let nomeProduto = "Telemedicina"; 
        let tags = [];
        let isB2B = false;

        switch (origem_produto) {
            case 'medicina_b2b':
                isB2B = true;
                targetPipelineId = PIPELINE_B2B_ID;
                nomeProduto = null;
                break;
            case 'medicina_b2c': 
                targetPipelineId = PIPELINE_B2C_ID;
                nomeProduto = "Telemedicina";
                break;
            case 'telemedicina_b2b':
                isB2B = true;
                targetPipelineId = PIPELINE_B2B_ID;
                nomeProduto = "Telemedicina Empresarial"; 
                break;
            case 'geral':
                isB2B = true;
                nomeProduto = null;
                targetPipelineId = PIPELINE_B2B_ID;
                break;
            case 'odonto_b2b':
                isB2B = true;
                targetPipelineId = PIPELINE_B2B_ID;
                nomeProduto = "Plano Odontológico Empresarial";
                break;
            case 'odonto_b2c':
                targetPipelineId = PIPELINE_B2C_ID;
                nomeProduto = "Plano Odontológico";
                break;
            default:
                tags = [{name: "SITE_GERAL"}];
        }

        console.log(`🚀 Processando: ${nome} | Produto: ${nomeProduto} | Canal: ${canalOrigemFinal}`);

        // 4. Montagem do Payload
        const kommoPayload = [
            {
                name: isB2B && empresa ? `${nome} - ${empresa}` : nome,
                pipeline_id: targetPipelineId,
                _embedded: {
                    tags: tags,
                    contacts: [
                        {
                            first_name: nome,
                            custom_fields_values: [
                                {
                                    field_code: "PHONE",
                                    values: [{ value: telefone, enum_code: "WORK" }]
                                },
                                {
                                    field_code: "EMAIL",
                                    values: [{ value: email, enum_code: "WORK" }]
                                },
                                // Cargo (Apenas se B2B)
                                ...(isB2B && cargo ? [{
                                    field_id: ID_CAMPO_POSICAO,
                                    values: [{ value: cargo }]
                                }] : [])
                            ]
                        }
                    ],
                    companies: isB2B && empresa ? [
                        { name: empresa }
                    ] : []
                },
                custom_fields_values: [
                    // Campo Produto (Só se tiver nomeProduto)
                    ...(nomeProduto ? [{
                        field_id: ID_CAMPO_PRODUTO,
                        values: [{ value: nomeProduto }]
                    }] : []),
                    
                    // Campo Canal de Origem (Lógica Nova)
                    {
                        field_id: ID_CANAL_ORIGEM, 
                        values: [{ value: canalOrigemFinal }]
                    }
                ]
            }
        ];

        // 5. Envio ao Kommo
        const url = `https://${KOMMO_SUBDOMAIN}.kommo.com/api/v4/leads/complex`;
        
        const response = await axios.post(url, kommoPayload, {
            headers: {
                'Authorization': `Bearer ${KOMMO_TOKEN}`,
                'Content-Type': 'application/json'
            }
        });

        console.log("✅ SUCESSO! Lead criado ID:", response.data[0].id);
        res.json({ success: true, id: response.data[0].id });

    } catch (error) {
        const erroMsg = error.response?.data ? JSON.stringify(error.response.data, null, 2) : error.message;
        console.error("❌ ERRO KOMMO:", erroMsg);
        res.status(500).json({ error: erroMsg });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🔥 Server integrador rodando na porta ${PORT}`));